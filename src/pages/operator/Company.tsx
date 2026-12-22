// The company's public profile, logo and verification documents.
import { zodResolver } from '@hookform/resolvers/zod';
import { Building2, Camera } from 'lucide-react';
import { useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import type { RequestError } from '../../api/error.ts';
import { api } from '../../api/index.js';
import { CompanyDocuments } from '../../components/CompanyDocuments.tsx';
import { showFieldErrors } from '../../components/forms.ts';
import { ErrorAlert, Field } from '../../components/ui.jsx';
import { useAction } from '../../hooks.js';
import { photoTypes, toLogo } from '../../services/avatar.ts';
import { useI18n } from '../../state/language.tsx';
import type { Company as CompanyData } from '../../types/operator.ts';
import { companySchema, type CompanyValues } from '../../validators/operator.ts';
import { Loaded, PageHeading } from '../agency/shared.jsx';

const cardStyle = 'card grid gap-5 p-5 sm:p-8';

/** A company that is not approved and selling says so first. */
function StatusNote({ company }: { company: CompanyData }) {
  const { t } = useI18n();
  if (company.status === 'approved') return null;
  const reason = company.suspensionReason ?? company.rejectionReason;
  return (
    <section className="rounded-2xl border border-accent/40 bg-accent-pale p-5" aria-labelledby="status-title">
      <h2 id="status-title" className="text-lg">{t(`operatorStatus.${company.status}`)}</h2>
      {reason && <p className="mt-1">{t('apply.reason', { reason })}</p>}
      <p className="mt-1">{t(`operatorNext.${company.status}`)}</p>
    </section>
  );
}

export function CompanyLogo({
  company, onChange,
}: { company: CompanyData; onChange: (company: CompanyData) => void }) {
  const { t } = useI18n();
  const input = useRef<HTMLInputElement>(null);
  const uploading = useAction(async (file: File) => {
    onChange(await api.uploadCompanyLogo!(await toLogo(file)));
    toast.success(t('company.logoSaved'));
  });
  const editable = company.status !== 'suspended';
  return (
    <section className={cardStyle} aria-labelledby="logo-title">
      <h2 id="logo-title" className="text-xl">{t('company.logo')}</h2>
      <div className="flex flex-wrap items-center gap-5">
        <span className="grid size-24 place-items-center overflow-hidden rounded-2xl border border-line bg-white">
          {company.logo
            ? <img src={company.logo} alt="" className="max-h-full max-w-full object-contain" />
            : <Building2 size={36} strokeWidth={1.5} className="text-brand" aria-hidden="true" />}
        </span>
        {editable && (
          <>
            {/* The button opens this file field, so it is hidden from everyone. */}
            <input
              ref={input}
              type="file"
              hidden
              accept={photoTypes.join(',')}
              data-testid="logo-input"
              onChange={(event) => {
                const [file] = event.target.files ?? [];
                event.target.value = '';
                if (file) uploading.run(file);
              }}
            />
            <button
              type="button"
              className="button button-quiet"
              disabled={uploading.busy}
              onClick={() => input.current?.click()}
            >
              <Camera size={18} aria-hidden="true" />
              {uploading.busy
                ? t('profile.uploading')
                : t(company.logo ? 'company.changeLogo' : 'company.addLogo')}
            </button>
          </>
        )}
      </div>
      <p className="text-sm text-ink-soft">{t('company.logoHint')}</p>
      {uploading.error && <ErrorAlert error={uploading.error} title={t('company.logoFailed')} />}
    </section>
  );
}

const fieldNames: (keyof CompanyValues)[] = [
  'name', 'description', 'email', 'phone', 'street', 'city', 'region', 'registrationNumber', 'taxId',
];

const valuesOf = (company: CompanyData): CompanyValues => ({
  name: company.name,
  description: company.description,
  email: company.email,
  phone: company.phone,
  street: company.street,
  city: company.city,
  region: company.region,
  registrationNumber: company.registrationNumber,
  taxId: company.taxId,
});

function DetailsForm({
  company, onChange,
}: { company: CompanyData; onChange: (company: CompanyData) => void }) {
  const { t } = useI18n();
  const [failure, setFailure] = useState<RequestError | null>(null);
  const {
    register, handleSubmit, setError, reset, formState: { errors, isSubmitting },
  } = useForm<CompanyValues>({
    resolver: zodResolver(companySchema),
    defaultValues: valuesOf(company),
  });
  // Staff of an approved company ask support to rename it.
  const nameLocked = company.status === 'approved';
  const readOnly = company.status === 'suspended';

  async function submit(values: CompanyValues) {
    setFailure(null);
    try {
      const saved = await api.saveCompany!(values) as CompanyData;
      onChange(saved);
      reset(valuesOf(saved));
      toast.success(t('account.saved'));
    } catch (error) {
      const failed = error as RequestError;
      if (!showFieldErrors<CompanyValues>(failed, fieldNames, setError)) setFailure(failed);
    }
  }

  const field = (name: keyof CompanyValues) => ({
    ...register(name),
    error: errors[name]?.message,
    readOnly,
  });

  return (
    <form noValidate onSubmit={handleSubmit(submit)} className={cardStyle} aria-labelledby="details-title">
      <div>
        <h2 id="details-title" className="text-xl">{t('company.details')}</h2>
        <p className="mt-1 text-sm text-ink-soft">{t('company.detailsHint')}</p>
      </div>
      {failure && <ErrorAlert error={failure} title={t('agency.changeFailed')} />}
      <Field
        label={t('apply.companyName')}
        autoComplete="organization"
        hint={nameLocked ? t('company.nameLocked') : undefined}
        {...field('name')}
        readOnly={readOnly || nameLocked}
      />
      <Field as="textarea" rows={4} label={t('apply.description')} hint={t('apply.optional')} {...field('description')} />
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label={t('apply.email')} type="email" autoComplete="email" {...field('email')} />
        <Field label={t('apply.phone')} type="tel" autoComplete="tel" {...field('phone')} />
      </div>
      <Field label={t('company.street')} hint={t('apply.optional')} autoComplete="street-address" {...field('street')} />
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label={t('apply.city')} autoComplete="address-level2" {...field('city')} />
        <Field label={t('company.region')} hint={t('apply.optional')} autoComplete="address-level1" {...field('region')} />
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label={t('apply.registrationNumber')} hint={t('apply.optional')} {...field('registrationNumber')} />
        <Field label={t('company.taxId')} hint={t('apply.optional')} {...field('taxId')} />
      </div>
      {!readOnly && (
        <div>
          <button type="submit" className="button" disabled={isSubmitting}>
            {isSubmitting ? t('account.saving') : t('account.save')}
          </button>
        </div>
      )}
    </form>
  );
}

export function Company() {
  const { t } = useI18n();
  return (
    <>
      <PageHeading title={t('company.title')} />
      <Loaded id="company" load={api.getCompany!} title={t('company.loadFailed')}>
        {(company: CompanyData, { setData }) => (
          <div className="grid max-w-3xl gap-6">
            <StatusNote company={company} />
            <CompanyLogo company={company} onChange={setData} />
            <DetailsForm key={company.id} company={company} onChange={setData} />
            <CompanyDocuments company={company} onChange={setData} />
          </div>
        )}
      </Loaded>
    </>
  );
}
