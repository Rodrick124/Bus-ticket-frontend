// The super admin's list of administrators: add one, switch between admin and super admin, or
// take admin rights away. The backend allows this only to super admins (admins:manage).
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import type { RequestError } from '../../api/error.ts';
import { api } from '../../api/index.js';
import { ConfirmDialog } from '../../components/modals/ConfirmDialog.tsx';
import { ErrorAlert } from '../../components/ui.jsx';
import { useAction } from '../../hooks.js';
import { useI18n } from '../../state/language.tsx';
import { useSession } from '../../state/session.tsx';
import type { AdminUser, AssignableRole, Page } from '../../types/admin.ts';
import { Loaded, PageHeading, Panel } from '../agency/shared.jsx';
import { SetPasswordLink } from '../admin/Agencies.jsx';
import { AccountStatusTag } from '../admin/common.tsx';
import { AddLogin } from '../admin/Users.tsx';

/** Both admin roles, every page. There are few admins. */
async function loadAdmins(): Promise<AdminUser[]> {
  const all: AdminUser[] = [];
  for (const role of ['super_admin', 'admin'] as const) {
    let page = 1;
    let result: Page<AdminUser>;
    do {
      result = await api.listAdminUsers!({ page, role }) as Page<AdminUser>;
      all.push(...result.items);
      page += 1;
    } while (page <= result.pageCount);
  }
  return all;
}

interface Change { user: AdminUser; role: AssignableRole }

function AdminList({ admins, reload }: { admins: AdminUser[]; reload: () => void }) {
  const { t } = useI18n();
  const { user: me } = useSession();
  const [adding, setAdding] = useState(false);
  const [token, setToken] = useState('');
  const [change, setChange] = useState<Change | null>(null);
  const saving = useAction(async () => {
    await api.setUserRole!(change!.user.id, change!.role);
    toast.success(t('superAdmin.roleChanged', { name: change!.user.name || change!.user.email, role: t(`role.${change!.role}`) }));
    setChange(null);
    reload();
  });
  const ask = (user: AdminUser, role: AssignableRole) => {
    saving.clearError();
    setChange({ user, role });
  };

  return (
    <>
      {token && <SetPasswordLink token={token} />}
      <Panel
        title={t('superAdmin.adminCount', { count: admins.length })}
        action={(
          <button type="button" className="button" aria-expanded={adding} onClick={() => setAdding(!adding)}>
            <Plus size={18} aria-hidden="true" />
            {t('superAdmin.addAdmin')}
          </button>
        )}
      >
        {adding && (
          <AddLogin
            roles={['admin', 'super_admin']}
            onAdded={({ previewToken }) => {
              setAdding(false);
              setToken(previewToken ?? '');
              toast.success(t('admin.loginAdded'));
              reload();
            }}
            onClose={() => setAdding(false)}
          />
        )}
        <ul className="divide-y divide-line">
          {admins.map((admin) => {
            const isYou = admin.email === me?.email;
            const name = admin.name || admin.email;
            const other: AssignableRole = admin.role === 'admin' ? 'super_admin' : 'admin';
            return (
              <li key={admin.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                <div className="min-w-0">
                  <p className="font-semibold break-words">
                    <Link className="link" to={`/admin/users/${admin.id}`}>{name}</Link>
                    {isYou && <span className="ml-2 text-sm font-medium text-ink-soft">{t('admin.you')}</span>}
                  </p>
                  <p className="text-sm break-words text-ink-soft">{`${admin.email} · ${t(`role.${admin.role}`)}`}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <AccountStatusTag status={admin.status} t={t} />
                  {!isYou && (
                    <>
                      <button
                        type="button"
                        className="button button-quiet min-h-10 py-1.5 text-sm"
                        aria-label={t(other === 'admin' ? 'superAdmin.makeAdminLabel' : 'superAdmin.makeSuperLabel', { name })}
                        onClick={() => ask(admin, other)}
                      >
                        {t(other === 'admin' ? 'superAdmin.makeAdmin' : 'superAdmin.makeSuper')}
                      </button>
                      <button
                        type="button"
                        className="button button-soft min-h-10 py-1.5 text-sm"
                        aria-label={t('superAdmin.removeLabel', { name })}
                        onClick={() => ask(admin, 'passenger')}
                      >
                        {t('superAdmin.remove')}
                      </button>
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </Panel>
      <ConfirmDialog
        open={Boolean(change)}
        onClose={() => setChange(null)}
        title={change
          ? t(change.role === 'passenger' ? 'superAdmin.confirmRemove' : 'superAdmin.confirmRole', {
            name: change.user.name || change.user.email, role: t(`role.${change.role}`),
          })
          : ''}
        confirmLabel={t('superAdmin.yesChange')}
        cancelLabel={t('common.keep')}
        busy={saving.busy}
        error={saving.error && <ErrorAlert error={saving.error as RequestError} title={t('agency.changeFailed')} />}
        onConfirm={() => saving.run()}
      >
        <p>{t(change?.role === 'passenger' ? 'superAdmin.removeText' : 'superAdmin.roleText')}</p>
      </ConfirmDialog>
    </>
  );
}

export function SuperAdmins() {
  const { t } = useI18n();
  return (
    <>
      <PageHeading title={t('superAdmin.admins')} />
      <p className="mb-6 max-w-2xl text-ink-soft">{t('superAdmin.adminsIntro')}</p>
      <Loaded id="super-admins" load={loadAdmins} title={t('superAdmin.loadFailed')}>
        {(admins: AdminUser[], { reload }) => <AdminList admins={admins} reload={reload} />}
      </Loaded>
    </>
  );
}
