import { useState } from 'react';
import { Link } from 'react-router';
import { api } from '../../api/index.js';
import { Field, PreviewTool } from '../../components/ui.jsx';
import { useI18n } from '../../state/language.jsx';
import {
  Loaded, PageHeading, Panel, Problem, useChange,
} from '../agency/shared.jsx';

/** The preview sends no email, so show the link the new account would receive. */
export function SetPasswordLink({ token }) {
  const { t } = useI18n();
  return (
    <div className="mb-5">
      <p role="status" className="mb-2 font-semibold">{t('admin.loginAdded')}</p>
      <PreviewTool>
        <Link className="link" to={`/reset-password?token=${token}`}>{t('admin.setPassword')}</Link>
        <p className="mt-1">{t('admin.signOutFirst')}</p>
      </PreviewTool>
    </div>
  );
}

function AgencyForm({ agency, onSaved, onClose }) {
  const { t } = useI18n();
  const [form, setForm] = useState(() => ({
    name: agency?.name ?? '',
    paymentEn: agency?.paymentInstructions.en ?? '',
    paymentFr: agency?.paymentInstructions.fr ?? '',
    staffName: '',
    email: '',
  }));
  const saving = useChange(
    () => (agency ? api.updateAgency(agency.id, form) : api.addAgency(form)),
    onSaved,
  );
  const bind = (name) => ({
    name,
    value: form[name],
    error: saving.errors[name],
    autoComplete: 'off',
    onChange: (event) => setForm({ ...form, [name]: event.target.value }),
  });
  return (
    <form
      noValidate
      className="grid gap-4 border-b border-line bg-canvas p-5"
      onSubmit={(event) => {
        event.preventDefault();
        saving.run();
      }}
    >
      <Field label={t('admin.agencyName')} {...bind('name')} />
      <Field label={t('admin.paymentEn')} {...bind('paymentEn')} />
      <Field label={t('admin.paymentFr')} {...bind('paymentFr')} />
      {!agency && (
        <>
          <Field label={t('admin.firstStaff')} {...bind('staffName')} />
          <Field label={t('admin.firstStaffEmail')} type="email" {...bind('email')} />
        </>
      )}
      <Problem error={saving.error} />
      <div className="flex flex-wrap gap-3">
        <button type="submit" className="button" disabled={saving.busy}>{t('agency.save')}</button>
        <button type="button" className="button button-quiet" onClick={onClose}>
          {t('agency.close')}
        </button>
      </div>
    </form>
  );
}

function Agency({ agency, onSaved }) {
  const { t, localized } = useI18n();
  const [editing, setEditing] = useState(false);
  const [suspending, setSuspending] = useState(false);
  const [reason, setReason] = useState('');
  const changing = useChange(
    () => api.setAgencySuspended(agency.id, !agency.suspended, reason),
    () => {
      setSuspending(false);
      setReason('');
      onSaved();
    },
  );
  return (
    <li>
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
        <div className="min-w-0">
          <p className="font-semibold break-words">{agency.name}</p>
          <p className="text-sm text-ink-soft">
            {t('admin.staffCount', { count: agency.staff })}
            {agency.suspended && ` · ${t('admin.suspended')}`}
          </p>
          <p className="text-sm text-ink-soft">{localized(agency.paymentInstructions)}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="button button-quiet"
            aria-expanded={editing}
            aria-label={t('agency.editLabel', { name: agency.name })}
            onClick={() => setEditing(!editing)}
          >
            {t('agency.edit')}
          </button>
          <button
            type="button"
            className="button button-quiet"
            disabled={changing.busy}
            aria-expanded={agency.suspended ? undefined : suspending}
            aria-label={agency.suspended
              ? t('admin.restoreLabel', { name: agency.name })
              : t('admin.suspendLabel', { name: agency.name })}
            onClick={() => (agency.suspended ? changing.run() : setSuspending(!suspending))}
          >
            {agency.suspended ? t('admin.restore') : t('admin.suspend')}
          </button>
        </div>
      </div>
      {suspending && (
        <form
          noValidate
          className="grid gap-4 border-t border-line bg-accent-pale p-5"
          onSubmit={(event) => {
            event.preventDefault();
            changing.run();
          }}
        >
          <p>{t('admin.suspendText')}</p>
          <Field
            label={t('agency.reason')}
            value={reason}
            error={changing.errors.reason}
            onChange={(event) => setReason(event.target.value)}
          />
          <button type="submit" className="button justify-self-start" disabled={changing.busy}>
            {t('admin.yesSuspend')}
          </button>
        </form>
      )}
      <Problem error={changing.error} />
      {editing && (
        <AgencyForm
          agency={agency}
          onSaved={() => {
            setEditing(false);
            onSaved();
          }}
          onClose={() => setEditing(false)}
        />
      )}
    </li>
  );
}

function List({ agencies, onSaved }) {
  const { t } = useI18n();
  const [adding, setAdding] = useState(false);
  const [token, setToken] = useState('');
  return (
    <>
      {token && <SetPasswordLink token={token} />}
      <Panel
        title={t('admin.agencyCount', { count: agencies.length })}
        action={(
          <button type="button" className="button" onClick={() => setAdding(true)}>
            {t('admin.addAgency')}
          </button>
        )}
      >
        {adding && (
          <AgencyForm
            onSaved={({ previewToken }) => {
              setAdding(false);
              setToken(previewToken);
              onSaved();
            }}
            onClose={() => setAdding(false)}
          />
        )}
        <ul className="divide-y divide-line">
          {agencies.map((agency) => <Agency key={agency.id} agency={agency} onSaved={onSaved} />)}
        </ul>
      </Panel>
    </>
  );
}

export function AdminAgencies() {
  const { t } = useI18n();
  return (
    <>
      <PageHeading title={t('admin.agencies')} />
      <Loaded id="admin-agencies" load={api.listAdminAgencies}>
        {(agencies, result) => (
          <List
            agencies={agencies}
            onSaved={async () => result.setData(await api.listAdminAgencies())}
          />
        )}
      </Loaded>
    </>
  );
}
