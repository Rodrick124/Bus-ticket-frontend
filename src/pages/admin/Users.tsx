// Every account, one page at a time. Admins open an account to suspend it or change its role, and
// add logins for operator staff, agents and (super admins only) other admins.
import { Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import type { ApiError, RequestError } from '../../api/error.ts';
import { api } from '../../api/index.js';
import {
  ErrorAlert, Field, LoadError, Loading, Pagination,
} from '../../components/ui.jsx';
import {
  can, isStaffRole, PERMISSIONS, ROLES,
} from '../../constants/permissions.ts';
import { useAction, useLoad } from '../../hooks.js';
import { useI18n } from '../../state/language.tsx';
import { useSession } from '../../state/session.tsx';
import type {
  AccountStatus, AdminUser, LoginForm, OperatorSummary, Page, UserFilters,
} from '../../types/admin.ts';
import { PageHeading, Panel, Select } from '../agency/shared.jsx';
import { SetPasswordLink } from './Agencies.jsx';
import { AccountStatusTag } from './common.tsx';

const STATUSES: AccountStatus[] = ['active', 'suspended', 'deactivated'];
const emptyLogin: LoginForm = {
  name: '', email: '', phone: '', role: 'operator', operatorId: '',
};

interface Loaded<T> {
  data: T | undefined;
  loading: boolean;
  error: RequestError | null;
  reload: () => void;
}

/** `roles` narrows the roles offered, as on the super admin's admins page. */
export function AddLogin({ onAdded, onClose, roles }: {
  onAdded: (result: { user: AdminUser | null; previewToken: string | null }) => void;
  onClose: () => void;
  roles?: LoginForm['role'][];
}) {
  const { t } = useI18n();
  const { user } = useSession();
  const [form, setForm] = useState<LoginForm>({ ...emptyLogin, role: roles?.[0] ?? emptyLogin.role });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const choices: LoginForm['role'][] = roles ?? [
    'operator', 'agent', ...(can(user, PERMISSIONS.ADMINS_MANAGE) ? ['admin', 'super_admin'] as const : []),
  ];
  const needsOperator = choices.some(isStaffRole);
  const operators = useLoad(
    needsOperator ? 'admin-login-operators' : null,
    () => api.listAdminOperators!({ status: 'approved' }),
  ) as Loaded<OperatorSummary[]>;
  const adding = useAction(async () => {
    setErrors({});
    try {
      onAdded(await api.addLogin!(form));
    } catch (error) {
      const failed = error as ApiError;
      if (failed.code !== 'VALIDATION') throw error;
      setErrors(failed.fields ?? {});
    }
  });
  const bind = (name: keyof LoginForm) => ({
    name,
    value: form[name],
    error: errors[name],
    autoComplete: 'off',
    onChange: (event: { target: { value: string } }) => setForm({ ...form, [name]: event.target.value }),
  });

  return (
    <form
      noValidate
      aria-label={t('admin.addLogin')}
      className="grid gap-4 border-b border-line bg-canvas p-5 sm:grid-cols-2"
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        adding.run();
      }}
    >
      <p className="text-sm text-ink-soft sm:col-span-2">{t('userAdmin.addHint')}</p>
      <Field label={t('account.name')} {...bind('name')} />
      <Field label={t('account.email')} type="email" {...bind('email')} />
      <Field label={t('account.phone')} type="tel" {...bind('phone')} />
      <Select label={t('admin.role')} options={choices.map((id) => [id, t(`role.${id}`)])} {...bind('role')} />
      {isStaffRole(form.role) && (
        <div className="sm:col-span-2">
          {operators.error
            ? <LoadError error={operators.error} onRetry={operators.reload} />
            : (
              <Select
                label={t('userAdmin.operator')}
                options={(operators.data ?? []).map(({ id, name }) => [id, name])}
                {...bind('operatorId')}
              />
            )}
        </div>
      )}
      {adding.error && (
        <div className="sm:col-span-2"><ErrorAlert error={adding.error} title={t('agency.changeFailed')} /></div>
      )}
      <div className="flex flex-wrap gap-3 sm:col-span-2">
        <button type="submit" className="button" disabled={adding.busy}>{t('admin.addLogin')}</button>
        <button type="button" className="button button-quiet" onClick={onClose}>{t('agency.close')}</button>
      </div>
    </form>
  );
}

function Row({ user, isYou }: { user: AdminUser; isYou: boolean }) {
  const { t } = useI18n();
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
      <div className="min-w-0">
        <p className="font-semibold break-words">
          <Link className="link" to={`/admin/users/${user.id}`}>{user.name || user.email}</Link>
          {isYou && <span className="ml-2 text-sm font-medium text-ink-soft">{t('admin.you')}</span>}
        </p>
        <p className="text-sm break-words text-ink-soft">
          {[user.email, t(`role.${user.role}`), user.operatorName].filter(Boolean).join(' · ')}
        </p>
      </div>
      <AccountStatusTag status={user.status} t={t} />
    </li>
  );
}

export function AdminUsers() {
  const { t } = useI18n();
  const [params, setParams] = useSearchParams();
  const page = Math.max(1, Number(params.get('page')) || 1);
  const role = params.get('role') ?? '';
  const status = params.get('status') ?? '';
  const search = params.get('q') ?? '';
  const [typed, setTyped] = useState(search);
  const [adding, setAdding] = useState(false);
  const [token, setToken] = useState('');
  const list = useLoad(
    `admin-users-${page}-${role}-${status}-${search}`,
    () => api.listAdminUsers!({
      page, role: role as UserFilters['role'], status: status as UserFilters['status'], search,
    }),
    { refresh: true },
  ) as Loaded<Page<AdminUser> & { you: string }>;

  /** Any filter but the page number starts again from the first page. */
  function change(values: Record<string, string>) {
    const next = new URLSearchParams(params);
    for (const [name, value] of Object.entries(values)) {
      if (value) next.set(name, value);
      else next.delete(name);
    }
    if (!('page' in values)) next.delete('page');
    setParams(next, { replace: !('page' in values) });
  }

  return (
    <>
      <PageHeading title={t('admin.users')}>
        <button type="button" className="button" aria-expanded={adding} onClick={() => setAdding(!adding)}>
          <Plus size={18} aria-hidden="true" />
          {t('admin.addLogin')}
        </button>
      </PageHeading>
      {token && <SetPasswordLink token={token} />}
      <form
        className="mb-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_12rem_12rem_auto] lg:items-end"
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          change({ q: typed.trim() });
        }}
      >
        <Field
          type="search"
          label={t('admin.searchUsers')}
          value={typed}
          onChange={(event: { target: { value: string } }) => setTyped(event.target.value)}
        />
        <Select
          label={t('admin.role')}
          empty={t('admin.allRoles')}
          options={ROLES.map((id) => [id, t(`role.${id}`)])}
          value={role}
          onChange={(event: { target: { value: string } }) => change({ role: event.target.value })}
        />
        <Select
          label={t('userAdmin.status')}
          empty={t('userAdmin.allStatuses')}
          options={STATUSES.map((id) => [id, t(`accountStatus.${id}`)])}
          value={status}
          onChange={(event: { target: { value: string } }) => change({ status: event.target.value })}
        />
        <button type="submit" className="button button-quiet">{t('operatorAdmin.find')}</button>
      </form>
      {adding && (
        <div className="card mb-6 overflow-hidden">
          <AddLogin
            onAdded={({ user, previewToken }) => {
              setAdding(false);
              setToken(previewToken ?? '');
              toast.success(t('admin.loginAdded'));
              if (user) list.reload();
            }}
            onClose={() => setAdding(false)}
          />
        </div>
      )}
      {list.loading && <Loading />}
      {list.error && <LoadError error={list.error} onRetry={list.reload} />}
      {list.data && (
        <>
          <Panel title={t('admin.userCount', { count: list.data.total })}>
            {list.data.items.length === 0
              ? <p className="p-5 text-ink-soft">{t('admin.noUsers')}</p>
              : (
                <ul className="divide-y divide-line">
                  {list.data.items.map((user) => (
                    <Row key={user.id} user={user} isYou={user.id === list.data!.you} />
                  ))}
                </ul>
              )}
          </Panel>
          {list.data.pageCount > 1 && (
            <Pagination
              page={list.data.page}
              pageCount={list.data.pageCount}
              onChange={(next: number) => change({ page: String(next) })}
            />
          )}
        </>
      )}
    </>
  );
}
