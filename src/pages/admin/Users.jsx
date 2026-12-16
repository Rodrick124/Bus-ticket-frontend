import { useState } from 'react';
import { api } from '../../api/index.js';
import { Field, Pagination } from '../../components/ui.jsx';
import {
  can, isStaffRole, PERMISSIONS, ROLES,
} from '../../constants/permissions.ts';
import { useI18n } from '../../state/language.tsx';
import { useSession } from '../../state/session.tsx';
import {
  Loaded, PageHeading, Panel, Problem, Select, useChange,
} from '../agency/shared.jsx';
import { SetPasswordLink } from './Agencies.jsx';

const PAGE_SIZE = 10;

function AddLogin({ agencies, onSaved, onClose }) {
  const { t } = useI18n();
  const { user } = useSession();
  const [form, setForm] = useState({
    staffName: '', email: '', role: 'operator', agencyId: '',
  });
  // Only a super admin can add other admins.
  const choices = ['operator', 'agent', ...(can(user, PERMISSIONS.ADMINS_MANAGE) ? ['admin'] : [])];
  const adding = useChange(() => api.addLogin(form), onSaved);
  const bind = (name) => ({
    name,
    value: form[name],
    error: adding.errors[name],
    autoComplete: 'off',
    onChange: (event) => setForm({ ...form, [name]: event.target.value }),
  });
  return (
    <form
      noValidate
      className="grid gap-4 border-b border-line bg-canvas p-5 sm:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault();
        adding.run();
      }}
    >
      <Field label={t('account.name')} {...bind('staffName')} />
      <Field label={t('account.email')} type="email" {...bind('email')} />
      <Select
        label={t('admin.role')}
        options={choices.map((id) => [id, t(`role.${id}`)])}
        {...bind('role')}
      />
      {isStaffRole(form.role) && (
        <Select
          label={t('trip.agency')}
          options={agencies.map(({ id, name }) => [id, name])}
          {...bind('agencyId')}
        />
      )}
      <div className="sm:col-span-2"><Problem error={adding.error} /></div>
      <div className="flex flex-wrap gap-3 sm:col-span-2">
        <button type="submit" className="button" disabled={adding.busy}>{t('agency.save')}</button>
        <button type="button" className="button button-quiet" onClick={onClose}>
          {t('agency.close')}
        </button>
      </div>
    </form>
  );
}

function User({
  user, agency, isYou, onSaved,
}) {
  const { t } = useI18n();
  const blocking = useChange(() => api.setUserBlocked(user.id, !user.blocked), onSaved);
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
      <div className="min-w-0">
        <p className="font-semibold break-words">{user.name || user.email}</p>
        <p className="text-sm break-words text-ink-soft">
          {user.email}{' · '}{t(`role.${user.role}`)}
          {agency && ` · ${agency.name}`}
          {user.blocked && ` · ${t('admin.blocked')}`}
        </p>
        <Problem error={blocking.error} />
      </div>
      {isYou
        ? <p className="text-sm font-medium">{t('admin.you')}</p>
        : (
          <button
            type="button"
            className="button button-quiet"
            disabled={blocking.busy}
            aria-label={user.blocked
              ? t('admin.unblockLabel', { name: user.email })
              : t('admin.blockLabel', { name: user.email })}
            onClick={blocking.run}
          >
            {user.blocked ? t('admin.unblock') : t('admin.block')}
          </button>
        )}
    </li>
  );
}

function List({ data, onSaved }) {
  const { t } = useI18n();
  const { you, users, agencies } = data;
  const [query, setQuery] = useState('');
  const [role, setRole] = useState('');
  const [page, setPage] = useState(1);
  const [adding, setAdding] = useState(false);
  const [token, setToken] = useState('');
  const wanted = query.trim().toLowerCase();
  const found = users.filter((user) => (!role || user.role === role)
    && `${user.name} ${user.email}`.toLowerCase().includes(wanted));
  const pageCount = Math.ceil(found.length / PAGE_SIZE);
  const current = Math.max(1, Math.min(page, pageCount));
  return (
    <>
      {token && <SetPasswordLink token={token} />}
      <div className="mb-5 flex flex-wrap items-end gap-4">
        <Field
          className="w-full max-w-md"
          type="search"
          label={t('admin.searchUsers')}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setPage(1);
          }}
        />
        <Select
          className="w-full sm:w-56"
          label={t('admin.role')}
          empty={t('admin.allRoles')}
          options={ROLES.map((id) => [id, t(`role.${id}`)])}
          value={role}
          onChange={(event) => {
            setRole(event.target.value);
            setPage(1);
          }}
        />
      </div>
      <Panel
        title={t('admin.userCount', { count: found.length })}
        action={(
          <button type="button" className="button" onClick={() => setAdding(true)}>
            {t('admin.addLogin')}
          </button>
        )}
      >
        {adding && (
          <AddLogin
            agencies={agencies}
            onSaved={({ previewToken }) => {
              setAdding(false);
              setToken(previewToken);
              onSaved();
            }}
            onClose={() => setAdding(false)}
          />
        )}
        {found.length === 0 && <p className="p-5 text-ink-soft">{t('admin.noUsers')}</p>}
        <ul className="divide-y divide-line">
          {found.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE).map((user) => (
            <User
              key={user.id}
              user={user}
              agency={agencies.find((item) => item.id === user.agencyId)}
              isYou={user.id === you}
              onSaved={onSaved}
            />
          ))}
        </ul>
      </Panel>
      {pageCount > 1 && <Pagination page={current} pageCount={pageCount} onChange={setPage} />}
    </>
  );
}

export function AdminUsers() {
  const { t } = useI18n();
  return (
    <>
      <PageHeading title={t('admin.users')} />
      <Loaded id="admin-users" load={api.listAdminUsers}>
        {(data, result) => (
          <List data={data} onSaved={async () => result.setData(await api.listAdminUsers())} />
        )}
      </Loaded>
    </>
  );
}
