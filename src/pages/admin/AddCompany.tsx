// A company the administrators checked themselves. It needs no application, and can start at once.
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import type { RequestError } from '../../api/error.ts';
import { api } from '../../api/index.js';
import { showFieldErrors } from '../../components/forms.ts';
import { ErrorAlert, Field } from '../../components/ui.jsx';
import { useI18n } from '../../state/language.tsx';
import type { AddCompanyForm } from '../../types/admin.ts';
import { addCompanySchema } from '../../validators/operator.ts';

const empty: AddCompanyForm = {
  companyName: '', companyEmail: '', companyPhone: '', city: '', registrationNumber: '',
  ownerName: '', ownerEmail: '', ownerPhone: '',
};
const names = Object.keys(empty) as (keyof AddCompanyForm)[];

export function AddCompany({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [failure, setFailure] = useState<RequestError | null>(null);
  const {
    register, handleSubmit, setError, formState: { errors, isSubmitting },
  } = useForm<AddCompanyForm>({ resolver: zodResolver(addCompanySchema), defaultValues: empty });

  async function submit(values: AddCompanyForm) {
    setFailure(null);
    try {
      const { id } = await api.addCompany(values);
      toast.success(t('addCompany.added', { email: values.ownerEmail.trim() }));
      navigate(`/admin/operators/${id}`);
    } catch (error) {
      const failed = error as RequestError;
      if (!showFieldErrors<AddCompanyForm>(failed, names, setError)) setFailure(failed);
    }
  }

  const field = (name: keyof AddCompanyForm) => ({
    ...register(name), error: errors[name]?.message, autoComplete: 'off',
  });
  return (
    <form
      noValidate
      aria-label={t('addCompany.title')}
      className="card mb-6 grid gap-6 p-5 sm:p-8"
      onSubmit={handleSubmit(submit)}
    >
      <p className="max-w-[65ch] text-ink-soft">{t('addCompany.intro')}</p>
      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-3 text-lg font-semibold">{t('addCompany.company')}</legend>
        <Field label={t('addCompany.name')} {...field('companyName')} />
        <Field label={t('addCompany.city')} {...field('city')} />
        <Field label={t('account.email')} type="email" {...field('companyEmail')} />
        <Field label={t('account.phone')} type="tel" {...field('companyPhone')} />
        <Field label={t('addCompany.registrationNumber')} {...field('registrationNumber')} />
      </fieldset>
      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-3 text-lg font-semibold">{t('addCompany.owner')}</legend>
        <p className="text-sm text-ink-soft sm:col-span-2">{t('addCompany.ownerHint')}</p>
        <Field className="sm:col-span-2" label={t('account.name')} {...field('ownerName')} />
        <Field label={t('account.email')} type="email" {...field('ownerEmail')} />
        <Field label={t('account.phone')} type="tel" {...field('ownerPhone')} />
      </fieldset>
      {failure && <ErrorAlert error={failure} title={t('agency.changeFailed')} />}
      <div className="flex flex-wrap gap-3">
        <button type="submit" className="button" disabled={isSubmitting}>{t('addCompany.title')}</button>
        <button type="button" className="button button-quiet" onClick={onClose}>{t('agency.close')}</button>
      </div>
    </form>
  );
}
