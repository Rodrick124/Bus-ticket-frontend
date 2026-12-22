// One account: who it is, and the two things an admin changes, its status and its role.
import { ArrowLeft } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import { toast } from 'sonner';
import { api } from '../../api/index.js';
import { ErrorAlert, Field } from '../../components/ui.jsx';
import {
  can, isAdminRole, isStaffRole, PERMISSIONS,
} from '../../constants/permissions.ts';
import { useAction } from '../../hooks.js';
import { useI18n } from '../../state/language.tsx';
import { useSession } from '../../state/session.tsx';
import {
  ASSIGNABLE_ROLES, type AccountStatus, type AdminUser, type AssignableRole,
} from '../../types/admin.ts';
import { Loaded, PageHeading, Panel, Select } from '../agency/shared.jsx';
import { AccountStatusTag, Facts } from './common.tsx';

const STATUSES: AccountStatus[] = ['active', 'suspended', 'deactivated'];

function StatusForm({ account, onSaved }: { account: AdminUser; onSaved: (user: AdminUser) => void }) {
  const { t } = useI18n();
  const [status, setStatus] = useState<AccountStatus>(account.status);
  const [reason, setReason] = useState('');
  const saving = useAction(async () => {
    onSaved(await api.setUserStatus!(account.id, status, reason) as AdminUser);
    setReason('');
    toast.success(t('userAdmin.statusSaved', { status: t(`accountStatus.${status}`) }));
  });
  return (
    <form
      noValidate
      aria-label={t('userAdmin.statusTitle')}
      className="grid gap-4 p-5"
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        saving.run();
      }}
    >
      <Select
        label={t('userAdmin.status')}
        options={STATUSES.map((id) => [id, t(`accountStatus.${id}`)])}
        value={status}
        onChange={(event: { target: { value: string } }) => setStatus(event.target.value as AccountStatus)}
      />
      <p className="text-sm text-ink-soft">{t(`accountStatusHint.${status}`)}</p>
      {status !== 'active' && (
        <Field
          as="textarea"
          rows={2}
          label={t('userAdmin.reason')}
          hint={t('userAdmin.reasonHint')}
          value={reason}
          onChange={(event: { target: { value: string } }) => setReason(event.target.value)}
        />
      )}
      {saving.error && <ErrorAlert error={saving.error} title={t('agency.changeFailed')} />}
      <div>
        <button type="submit" className="button" disabled={saving.busy || status === account.status}>
          {t('userAdmin.saveStatus')}
        </button>
      </div>
    </form>
  );
}

function RoleForm({ account, onSaved }: { account: AdminUser; onSaved: (user: AdminUser) => void }) {
  const { t } = useI18n();
  const { user } = useSession();
  const superAdmin = can(user, PERMISSIONS.ADMINS_MANAGE);
  const [role, setRole] = useState(account.role);
  const saving = useAction(async () => {
    onSaved(await api.setUserRole!(account.id, role as AssignableRole) as AdminUser);
    toast.success(t('userAdmin.roleSaved', { role: t(`role.${role}`) }));
  });
  const choices = ASSIGNABLE_ROLES.filter((id) => superAdmin || !isAdminRole(id));
  return (
    <form
      noValidate
      aria-label={t('userAdmin.roleTitle')}
      className="grid gap-4 p-5"
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        saving.run();
      }}
    >
      <Select
        label={t('admin.role')}
        options={choices.map((id) => [id, t(`role.${id}`)])}
        value={role}
        onChange={(event: { target: { value: string } }) => setRole(event.target.value as AssignableRole)}
      />
      {saving.error && <ErrorAlert error={saving.error} title={t('agency.changeFailed')} />}
      <div>
        <button type="submit" className="button" disabled={saving.busy || role === account.role || !role}>
          {t('userAdmin.saveRole')}
        </button>
      </div>
    </form>
  );
}

function Account({ account, setAccount }: { account: AdminUser; setAccount: (user: AdminUser) => void }) {
  const { t, formatDateTime } = useI18n();
  const { user } = useSession();
  // The signed-in account has no ID in the session; emails are unique.
  const isYou = user?.email === account.email;
  const protectedAdmin = isAdminRole(account.role) && !can(user, PERMISSIONS.ADMINS_MANAGE);
  const yesNo = (value: boolean) => t(value ? 'userAdmin.yes' : 'userAdmin.no');
  // Why this admin cannot change the account here, if they cannot.
  const locked = (isYou && 'userAdmin.yourAccount') || (protectedAdmin && 'userAdmin.adminOnly') || '';

  return (
    <>
      <p className="mb-4">
        <Link className="link inline-flex items-center gap-1.5" to="/admin/users">
          <ArrowLeft size={16} aria-hidden="true" />
          {t('userAdmin.back')}
        </Link>
      </p>
      <PageHeading title={account.name || account.email}>
        <AccountStatusTag status={account.status} t={t} />
      </PageHeading>
      <div className="grid gap-6">
        <Panel title={t('userAdmin.details')}>
          <Facts
            facts={[
              [t('account.email'), account.email],
              [t('account.phone'), account.phone || '—'],
              [t('admin.role'), t(`role.${account.role}`)],
              [t('userAdmin.operator'), account.operatorId
                ? <Link className="link" to={`/admin/operators/${account.operatorId}`}>{account.operatorName ?? account.operatorId}</Link>
                : '—'],
              [t('userAdmin.emailVerified'), yesNo(account.emailVerified)],
              [t('userAdmin.phoneVerified'), yesNo(account.phoneVerified)],
              [t('userAdmin.createdAt'), account.createdAt ? formatDateTime(account.createdAt) : '—'],
              [t('userAdmin.lastLogin'), account.lastLoginAt ? formatDateTime(account.lastLoginAt) : t('userAdmin.never')],
            ]}
          />
        </Panel>
        {locked
          ? <p className="card p-5 text-ink-soft">{t(locked)}</p>
          : (
            <div className="grid gap-6 lg:grid-cols-2">
              <Panel title={t('userAdmin.statusTitle')}>
                <StatusForm key={account.status} account={account} onSaved={setAccount} />
              </Panel>
              <Panel title={t('userAdmin.roleTitle')}>
                {isStaffRole(account.role)
                  ? <p className="p-5 text-ink-soft">{t('userAdmin.staffRole')}</p>
                  : <RoleForm key={account.role} account={account} onSaved={setAccount} />}
              </Panel>
            </div>
          )}
      </div>
    </>
  );
}

export function UserDetail() {
  const { t } = useI18n();
  const { userId = '' } = useParams();
  return (
    <Loaded id={`admin-user-${userId}`} load={() => api.getAdminUser!(userId)} title={t('userAdmin.loadFailed')}>
      {(account: AdminUser, { setData }) => <Account account={account} setAccount={setData} />}
    </Loaded>
  );
}
