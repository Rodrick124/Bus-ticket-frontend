import { useState } from 'react';
import { Link } from 'react-router';
import { api } from '../../api/index.js';
import { Field, PreviewTool } from '../../components/ui.jsx';
import { useI18n } from '../../state/language.tsx';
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

/**
 * INTEGRATION PLACEHOLDER: adds an operator, or edits the demo's name and payment instructions.
 * The backend has no endpoint for admins to add an operator yet.
 * @param {{ agency?: { id: string, name: string, paymentInstructions: { en: string, fr: string } }
 *   | null, onSaved: (result: any) => void, onClose: () => void }} props
 */
export function AgencyForm({ agency = null, onSaved, onClose }) {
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
