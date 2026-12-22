// A passenger applies to sell their bus company's trips, then adds the documents an admin checks.
// On approval the passenger becomes the operator's first staff member, and its owner.
import { zodResolver } from '@hookform/resolvers/zod';
import { Building2 } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { api } from '../api/index.js';
import type { RequestError } from '../api/error.ts';
import { CompanyDocuments } from '../components/CompanyDocuments.tsx';
import { ErrorAlert, Field, LoadError, Loading } from '../components/ui.jsx';
import { useAction, useLoad, useTitle } from '../hooks.js';
import { useI18n } from '../state/language.tsx';
import { useSession } from '../state/session.tsx';
import type { User } from '../types/domain.ts';
import type { Company } from '../types/operator.ts';
import { applicationSchema, type ApplicationValues } from '../validators/operator.ts';

interface Application {
  name: string;
  status: string;
  submittedAt: string | null;
  rejectionReason: string | null;
}

function Status({ application }: { application: Application }) {
  const { t, formatDateTime } = useI18n();
  return (
    <section className="card grid gap-3 p-5 sm:p-8" aria-labelledby="application-title">
      <h2 id="application-title" className="text-xl">{application.name}</h2>
      <p className="font-semibold">{t(`operatorStatus.${application.status}`)}</p>
      {application.submittedAt && (
        <p className="text-sm text-ink-soft">
          {t('apply.submitted', { time: formatDateTime(application.submittedAt) })}
        </p>
      )}
      {application.rejectionReason && (
        <p>{t('apply.reason', { reason: application.rejectionReason })}</p>
      )}
      <p className="text-sm text-ink-soft">{t(`operatorNext.${application.status}`)}</p>
    </section>
  );
}

function ApplicationForm({ onDone }: { onDone: (application: Application) => void }) {
  const { t } = useI18n();
  const { user } = useSession() as { user: User };
  const [failure, setFailure] = useState<RequestError | null>(null);
  const {
    register, handleSubmit, setError, formState: { errors, isSubmitting },
  } = useForm<ApplicationValues>({
    resolver: zodResolver(applicationSchema),
    defaultValues: {
      companyName: '', email: user.email, phone: user.phone, city: '', description: '',
      registrationNumber: '',
    },
  });

  async function submit(values: ApplicationValues) {
    setFailure(null);
    try {
      const application = await api.applyAsOperator(values) as Application;
      toast.success(t('apply.sent'));
      onDone(application);
    } catch (error) {
      const failed = error as RequestError & { fields?: Record<string, string> };
      if (failed.code === 'VALIDATION' && failed.fields) {
        for (const [name, code] of Object.entries(failed.fields)) {
          if (name in applicationSchema.shape) {
            setError(name as keyof ApplicationValues, { message: code }, { shouldFocus: true });
          }
        }
      }
      setFailure(failed);
    }
  }

  const field = (name: keyof ApplicationValues) => ({
    ...register(name),
    error: errors[name]?.message,
  });

  return (
    <form noValidate onSubmit={handleSubmit(submit)} className="card grid gap-5 p-5 sm:p-8">
      {failure && <ErrorAlert error={failure} title={t('apply.failed')} />}
      <Field label={t('apply.companyName')} autoComplete="organization" {...field('companyName')} />
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label={t('apply.email')} type="email" autoComplete="email" {...field('email')} />
        <Field label={t('apply.phone')} type="tel" autoComplete="tel" {...field('phone')} />
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label={t('apply.city')} autoComplete="address-level2" {...field('city')} />
        <Field
          label={t('apply.registrationNumber')}
          hint={t('apply.optional')}
          {...field('registrationNumber')}
        />
      </div>
      <Field
        as="textarea"
        rows={4}
        label={t('apply.description')}
        hint={t('apply.optional')}
        {...field('description')}
      />
      <div>
        <button type="submit" className="button" disabled={isSubmitting}>
          {isSubmitting ? t('apply.sending') : t('apply.send')}
        </button>
      </div>
    </form>
  );
}

/** An application needs documents before it can be approved. A refused one can be sent again. */
function ApplicationDocuments({ onResubmitted }: { onResubmitted: () => void }) {
  const { t } = useI18n();
  const company = useLoad('my-company', api.getCompany!, { refresh: true });
  const resending = useAction(async () => {
    company.setData(await api.resubmitApplication!());
    toast.success(t('apply.resent'));
    onResubmitted();
  });
  if (company.loading && !company.data) return <Loading />;
  if (company.error) return <LoadError error={company.error} onRetry={company.reload} />;
  const data = company.data as Company;
  return (
    <>
      {data.status !== 'approved' && !data.documents.length && (
        <p className="font-semibold">{t('apply.documentsNeeded')}</p>
      )}
      <CompanyDocuments company={data} onChange={company.setData} />
      {data.status === 'rejected' && (
        <section className="card grid gap-3 p-5 sm:p-8" aria-labelledby="resend-title">
          <h2 id="resend-title" className="text-xl">{t('apply.resendTitle')}</h2>
          <p className="text-ink-soft">{t('apply.resendText')}</p>
          {resending.error && <ErrorAlert error={resending.error} title={t('apply.failed')} />}
          <div>
            <button type="button" className="button" disabled={resending.busy} onClick={() => resending.run()}>
              {resending.busy ? t('apply.sending') : t('apply.resend')}
            </button>
          </div>
        </section>
      )}
    </>
  );
}

export function ApplyOperator() {
  const { t } = useI18n();
  useTitle(t('apply.title'));
  const mine = useLoad('my-application', api.getMyApplication, { refresh: true });
  const [sent, setSent] = useState<Application | null>(null);
  const application = (sent ?? mine.data) as Application | null;

  let body;
  if (mine.loading && !mine.data) body = <Loading />;
  else if (mine.error) body = <LoadError error={mine.error} onRetry={mine.reload} />;
  else if (application) {
    body = (
      <div className="grid gap-6">
        <Status application={application} />
        <ApplicationDocuments
          onResubmitted={() => {
            setSent(null);
            mine.reload();
          }}
        />
      </div>
    );
  }
  else body = <ApplicationForm onDone={setSent} />;

  return (
    <>
      <div className="mb-6 flex items-start gap-4">
        <span className="grid size-12 flex-none place-items-center rounded-2xl bg-brand-pale text-brand-deep">
          <Building2 size={26} strokeWidth={1.75} aria-hidden="true" />
        </span>
        <div>
          <h1 className="text-2xl">{t('apply.title')}</h1>
          <p className="mt-1 text-ink-soft">{t('apply.intro')}</p>
        </div>
      </div>
      {body}
    </>
  );
}
