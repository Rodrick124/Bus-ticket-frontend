// The company's manager accounts. Only the owner, who applied for the company, adds or removes
// them. Ticket agents have their own page.
import { zodResolver } from '@hookform/resolvers/zod';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import type { RequestError } from '../../api/error.ts';
import { api } from '../../api/index.js';
import { Tag } from '../../components/common/Tag.tsx';
import { showFieldErrors } from '../../components/forms.ts';
import { ConfirmDialog } from '../../components/modals/ConfirmDialog.tsx';
import { ErrorAlert, Field } from '../../components/ui.jsx';
import { useAction } from '../../hooks.js';
import { useI18n } from '../../state/language.tsx';
import type { Company, StaffMember } from '../../types/operator.ts';
import { staffSchema, type StaffValues } from '../../validators/operator.ts';
import { Loaded, PageHeading, Panel } from '../agency/shared.jsx';

const emptyPerson: StaffValues = { name: '', email: '', phone: '' };

/** The name, email and phone of a new staff member or agent. */
export function PersonFields({
  field,
}: {
  field: (name: keyof StaffValues) => Record<string, unknown>;
}) {
  const { t } = useI18n();
  return (
    <>
      <Field label={t('account.name')} autoComplete="off" {...field('name')} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('account.email')} type="email" autoComplete="off" {...field('email')} />
        <Field label={t('account.phone')} type="tel" autoComplete="off" {...field('phone')} />
      </div>
    </>
  );
}

function AddStaff({ onAdded, onClose }: { onAdded: (person: StaffMember) => void; onClose: () => void }) {
  const { t } = useI18n();
  const [failure, setFailure] = useState<RequestError | null>(null);
  const {
    register, handleSubmit, setError, formState: { errors, isSubmitting },
  } = useForm<StaffValues>({ resolver: zodResolver(staffSchema), defaultValues: emptyPerson });

  async function submit(values: StaffValues) {
    setFailure(null);
    try {
      onAdded(await api.addStaff!(values));
      toast.success(t('staff.added', { email: values.email.trim() }));
      onClose();
    } catch (error) {
      const failed = error as RequestError;
      if (!showFieldErrors<StaffValues>(failed, ['name', 'email', 'phone'], setError)) setFailure(failed);
    }
  }

  return (
    <form
      noValidate
      onSubmit={handleSubmit(submit)}
      className="grid gap-4 border-b border-line bg-canvas p-5"
      aria-label={t('staff.add')}
    >
      <p className="text-sm text-ink-soft">{t('staff.addHint')}</p>
      {failure && <ErrorAlert error={failure} title={t('agency.changeFailed')} />}
      <PersonFields field={(name) => ({ ...register(name), error: errors[name]?.message })} />
      <div className="flex flex-wrap gap-3">
        <button type="submit" className="button" disabled={isSubmitting}>{t('staff.add')}</button>
        <button type="button" className="button button-quiet" onClick={onClose}>{t('agency.close')}</button>
      </div>
    </form>
  );
}

function StaffList({
  staff, setStaff, isOwner, canChange,
}: {
  staff: StaffMember[];
  setStaff: (staff: StaffMember[]) => void;
  isOwner: boolean;
  canChange: boolean;
}) {
  const { t } = useI18n();
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<StaffMember | null>(null);
  const removal = useAction(async () => {
    await api.removeStaff!(removing!.id);
    setStaff(staff.filter((item) => item.id !== removing!.id));
    setRemoving(null);
    toast.success(t('staff.removed'));
  });
  const manages = isOwner && canChange;

  return (
    <>
      <Panel
        title={t('staff.count', { count: staff.length })}
        action={manages && (
          <button type="button" className="button" onClick={() => setAdding(true)}>
            <Plus size={18} aria-hidden="true" />
            {t('staff.add')}
          </button>
        )}
      >
        {adding && <AddStaff onAdded={(person) => setStaff([...staff, person])} onClose={() => setAdding(false)} />}
        <ul className="divide-y divide-line">
          {staff.map((person) => (
            <li key={person.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 font-semibold">
                  <span className="break-words">{person.name}</span>
                  {person.isOwner && <Tag tone="good">{t('staff.owner')}</Tag>}
                  {person.isYou && <Tag tone="quiet">{t('staff.you')}</Tag>}
                </p>
                <p className="text-sm break-words text-ink-soft">
                  {[person.email, person.phone].filter(Boolean).join(' · ')}
                </p>
              </div>
              {manages && !person.isOwner && (
                <button
                  type="button"
                  className="button button-soft min-h-10 py-1.5 text-sm"
                  aria-label={t('staff.removeLabel', { name: person.name })}
                  onClick={() => {
                    removal.clearError();
                    setRemoving(person);
                  }}
                >
                  {t('documents.remove')}
                </button>
              )}
            </li>
          ))}
        </ul>
        {!isOwner && <p className="border-t border-line px-5 py-3 text-sm text-ink-soft">{t('staff.ownerOnly')}</p>}
      </Panel>
      <ConfirmDialog
        open={Boolean(removing)}
        onClose={() => setRemoving(null)}
        title={t('staff.confirmRemove', { name: removing?.name ?? '' })}
        confirmLabel={t('documents.yesRemove')}
        cancelLabel={t('common.keep')}
        busy={removal.busy}
        error={removal.error && <ErrorAlert error={removal.error} title={t('agency.changeFailed')} />}
        onConfirm={() => removal.run()}
      >
        <p>{t('staff.removeText')}</p>
      </ConfirmDialog>
    </>
  );
}

const loadStaff = async () => {
  const [staff, company] = await Promise.all([api.listStaff!(), api.getCompany!()]);
  return { staff, company };
};

export function Staff() {
  const { t } = useI18n();
  return (
    <>
      <PageHeading title={t('staff.title')} />
      <p className="mb-6 max-w-[65ch] text-ink-soft">{t('staff.intro')}</p>
      <Loaded id="staff" load={loadStaff} title={t('staff.loadFailed')}>
        {({ staff, company }: { staff: StaffMember[]; company: Company }, { setData }) => (
          <StaffList
            staff={staff}
            setStaff={(next) => setData({ staff: next, company })}
            isOwner={company.isOwner}
            canChange={company.status === 'approved'}
          />
        )}
      </Loaded>
    </>
  );
}
