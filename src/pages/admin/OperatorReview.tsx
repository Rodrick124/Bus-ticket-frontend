// One company, as an admin sees it: the application and its documents, the people who run it, and
// the decisions an admin can take.
import { ArrowLeft } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { toast } from 'sonner';
import type { ApiError, RequestError } from '../../api/error.ts';
import { api } from '../../api/index.js';
import { DocumentRow } from '../../components/CompanyDocuments.tsx';
import { ConfirmDialog } from '../../components/modals/ConfirmDialog.tsx';
import { ErrorAlert, Field } from '../../components/ui.jsx';
import { config } from '../../config.ts';
import { useAction } from '../../hooks.js';
import { useI18n } from '../../state/language.tsx';
import type { OperatorReview as Review } from '../../types/admin.ts';
import { Loaded, PageHeading, Panel } from '../agency/shared.jsx';
import { AgencyForm } from './Agencies.jsx';
import { Facts, OperatorStatusTag } from './common.tsx';

type Decision = 'approve' | 'reject' | 'suspend' | 'reactivate';

/** Rejecting and suspending need a reason, which the company is shown. */
function ReasonForm({
  decision, onDone, onClose,
}: {
  decision: 'reject' | 'suspend';
  onDone: (reason: string) => Promise<void>;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [reason, setReason] = useState('');
  const [fieldError, setFieldError] = useState('');
  const saving = useAction(async () => {
    setFieldError('');
    try {
      await onDone(reason);
    } catch (error) {
      const failed = error as ApiError;
      if (failed.code !== 'VALIDATION' || !failed.fields?.reason) throw error;
      setFieldError(failed.fields.reason);
    }
  });
  return (
    <form
      noValidate
      className="grid gap-4 border-b border-line bg-canvas p-5"
      aria-label={t(`operatorReview.${decision}`)}
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        if (reason.trim().length < 5) setFieldError('reason');
        else saving.run();
      }}
    >
      <Field
        as="textarea"
        rows={3}
        label={t(decision === 'reject' ? 'operatorReview.rejectReason' : 'operatorReview.suspendReason')}
        hint={t('operatorReview.reasonHint')}
        value={reason}
        error={fieldError || undefined}
        onChange={(event: { target: { value: string } }) => setReason(event.target.value)}
      />
      {saving.error && <ErrorAlert error={saving.error} title={t('agency.changeFailed')} />}
      <div className="flex flex-wrap gap-3">
        <button type="submit" className="button" disabled={saving.busy}>
          {t(`operatorReview.${decision}`)}
        </button>
        <button type="button" className="button button-quiet" onClick={onClose}>{t('agency.close')}</button>
      </div>
    </form>
  );
}

function People({ review }: { review: Review }) {
  const { t } = useI18n();
  const working = review.status === 'approved' || review.status === 'suspended';
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <Panel title={t('operatorReview.staff', { count: review.staff.length })}>
        {review.staff.length === 0
          ? <p className="p-5 text-ink-soft">{t('operatorReview.nobody')}</p>
          : (
            <ul className="divide-y divide-line">
              {review.staff.map((person) => (
                <li key={person.id} className="px-5 py-3">
                  <p className="font-semibold break-words">
                    <Link className="link" to={`/admin/users/${person.id}`}>{person.name}</Link>
                  </p>
                  <p className="text-sm break-words text-ink-soft">
                    {[
                      person.email,
                      person.isOwner && t('staff.owner'),
                      !person.active && t('operatorReview.inactive'),
                    ].filter(Boolean).join(' · ')}
                  </p>
                </li>
              ))}
            </ul>
          )}
      </Panel>
      <Panel title={t('operatorReview.stations', { count: review.stations.length })}>
        {review.stations.length === 0
          ? <p className="p-5 text-ink-soft">{t(working ? 'operatorReview.noStations' : 'operatorReview.notYet')}</p>
          : (
            <ul className="divide-y divide-line">
              {review.stations.map((station) => (
                <li key={station.id} className="px-5 py-3">
                  <p className="font-semibold break-words">{station.name}</p>
                  <p className="text-sm text-ink-soft">
                    {[station.code, station.city, !station.active && t('operatorReview.inactive')]
                      .filter(Boolean).join(' · ')}
                  </p>
                </li>
              ))}
            </ul>
          )}
      </Panel>
      <Panel title={t('operatorReview.agents', { count: review.agents.length })}>
        {review.agents.length === 0
          ? <p className="p-5 text-ink-soft">{t(working ? 'operatorReview.noAgents' : 'operatorReview.notYet')}</p>
          : (
            <ul className="divide-y divide-line">
              {review.agents.map((agent) => (
                <li key={agent.id} className="px-5 py-3">
                  <p className="font-semibold break-words">
                    <Link className="link" to={`/admin/users/${agent.id}`}>{agent.name}</Link>
                  </p>
                  <p className="text-sm text-ink-soft">
                    {[agent.station ?? t('operatorReview.noStation'), !agent.active && t('operatorReview.inactive')]
                      .filter(Boolean).join(' · ')}
                  </p>
                </li>
              ))}
            </ul>
          )}
      </Panel>
    </div>
  );
}

function ReviewPage({ review, setReview }: { review: Review; setReview: (review: Review) => void }) {
  const { t, formatDateTime } = useI18n();
  const navigate = useNavigate();
  const [open, setOpen] = useState<Decision | 'edit' | null>(null);
  const approval = useAction(async () => {
    const approved = await api.approveOperator!(review.id) as Review;
    setOpen(null);
    toast.success(t('operatorReview.approved', { name: approved.name }));
    // The demo gives the new operator a new ID; the backend keeps it.
    if (approved.id !== review.id) navigate(`/admin/operators/${approved.id}`, { replace: true });
    else setReview(approved);
  });
  const reactivation = useAction(async () => {
    setReview(await api.reactivateOperator!(review.id) as Review);
    setOpen(null);
    toast.success(t('operatorReview.reactivated', { name: review.name }));
  });

  async function decide(decision: 'reject' | 'suspend', reason: string) {
    const change = decision === 'reject' ? api.rejectOperator! : api.suspendOperator!;
    setReview(await change(review.id, reason) as Review);
    setOpen(null);
    toast.success(t(decision === 'reject' ? 'operatorReview.rejected' : 'operatorReview.suspended', {
      name: review.name,
    }));
  }

  const pending = review.status === 'pending';
  const noDocuments = review.documents.length === 0;
  const address = [review.street, review.city, review.region].filter(Boolean).join(', ');

  return (
    <>
      <p className="mb-4">
        <Link className="link inline-flex items-center gap-1.5" to="/admin/operators">
          <ArrowLeft size={16} aria-hidden="true" />
          {t('operatorReview.back')}
        </Link>
      </p>
      <PageHeading title={review.name}>
        <OperatorStatusTag status={review.status} t={t} />
      </PageHeading>

      {review.rejectionReason && review.status === 'rejected' && (
        <div className="mb-5 rounded-2xl bg-alert-pale p-4">
          <p className="font-semibold">{t('operatorReview.rejectedBecause')}</p>
          <p className="break-words">{review.rejectionReason}</p>
        </div>
      )}
      {review.suspensionReason && review.status === 'suspended' && (
        <div className="mb-5 rounded-2xl bg-steel p-4">
          <p className="font-semibold">{t('operatorReview.suspendedBecause')}</p>
          <p className="break-words">{review.suspensionReason}</p>
        </div>
      )}

      <div className="grid gap-6">
        <Panel
          title={t('operatorReview.decision')}
          action={(
            <div className="flex flex-wrap gap-2">
              {pending && (
                <>
                  <button
                    type="button"
                    className="button"
                    disabled={noDocuments}
                    aria-describedby={noDocuments ? 'approve-hint' : undefined}
                    onClick={() => {
                      approval.clearError();
                      setOpen('approve');
                    }}
                  >
                    {t('operatorReview.approve')}
                  </button>
                  <button type="button" className="button button-soft" aria-expanded={open === 'reject'} onClick={() => setOpen('reject')}>
                    {t('operatorReview.reject')}
                  </button>
                </>
              )}
              {review.status === 'approved' && (
                <button type="button" className="button button-soft" aria-expanded={open === 'suspend'} onClick={() => setOpen('suspend')}>
                  {t('operatorReview.suspend')}
                </button>
              )}
              {review.status === 'suspended' && (
                <button
                  type="button"
                  className="button"
                  onClick={() => {
                    reactivation.clearError();
                    setOpen('reactivate');
                  }}
                >
                  {t('operatorReview.reactivate')}
                </button>
              )}
            </div>
          )}
        >
          {(open === 'reject' || open === 'suspend') && (
            <ReasonForm decision={open} onDone={(reason) => decide(open, reason)} onClose={() => setOpen(null)} />
          )}
          <p id="approve-hint" className="px-5 py-4 text-ink-soft">
            {t(pending
              ? (noDocuments ? 'operatorReview.needsDocuments' : 'operatorReview.pendingHint')
              : `operatorStateHint.${review.status}`)}
          </p>
        </Panel>

        <Panel title={t('operatorReview.company')}>
          {review.description && <p className="border-b border-line px-5 py-4 break-words">{review.description}</p>}
          <Facts
            facts={[
              [t('account.email'), review.email || '—'],
              [t('account.phone'), review.phone || '—'],
              [t('operatorReview.address'), address || '—'],
              [t('operatorReview.registrationNumber'), review.registrationNumber || '—'],
              [t('operatorReview.taxId'), review.taxId || '—'],
              [t('operatorReview.submittedAt'), review.submittedAt ? formatDateTime(review.submittedAt) : '—'],
              [t('operatorReview.owner'), review.owner
                ? (
                  <Link className="link" to={`/admin/users/${review.owner.id}`}>
                    {review.owner.name}
                  </Link>
                )
                : '—'],
              [t('operatorReview.ownerContact'), review.owner
                ? [review.owner.email, review.owner.phone].filter(Boolean).join(' · ')
                : '—'],
            ]}
          />
        </Panel>

        <Panel title={t('documents.title')}>
          {review.documents.length
            ? (
              <ul className="divide-y divide-line">
                {review.documents.map((document) => (
                  <DocumentRow
                    key={document.id}
                    document={document}
                    open={(documentId) => api.openOperatorDocument!(review.id, documentId)}
                  />
                ))}
              </ul>
            )
            : <p className="px-5 py-4 text-ink-soft">{t('operatorReview.noDocuments')}</p>}
        </Panel>

        <People review={review} />

        {/* INTEGRATION PLACEHOLDER: the demo's payment instructions. The backend has no such field. */}
        {review.paymentInstructions && !config.live && (
          <Panel
            title={t('operatorReview.paymentInstructions')}
            action={open !== 'edit' && (
              <button type="button" className="button button-quiet" onClick={() => setOpen('edit')}>
                {t('operatorReview.edit')}
              </button>
            )}
          >
            {open === 'edit'
              ? (
                <AgencyForm
                  agency={{ id: review.id, name: review.name, paymentInstructions: review.paymentInstructions }}
                  onSaved={async () => {
                    setOpen(null);
                    setReview(await api.getAdminOperator!(review.id) as Review);
                  }}
                  onClose={() => setOpen(null)}
                />
              )
              : <p className="px-5 py-4 break-words">{review.paymentInstructions.en}</p>}
          </Panel>
        )}
      </div>

      <ConfirmDialog
        open={open === 'approve'}
        onClose={() => setOpen(null)}
        title={t('operatorReview.confirmApprove', { name: review.name })}
        confirmLabel={t('operatorReview.approve')}
        cancelLabel={t('common.keep')}
        busy={approval.busy}
        error={approval.error && <ErrorAlert error={approval.error as RequestError} title={t('agency.changeFailed')} />}
        onConfirm={() => approval.run()}
      >
        <p>{t('operatorReview.approveText')}</p>
      </ConfirmDialog>
      <ConfirmDialog
        open={open === 'reactivate'}
        onClose={() => setOpen(null)}
        title={t('operatorReview.confirmReactivate', { name: review.name })}
        confirmLabel={t('operatorReview.reactivate')}
        cancelLabel={t('common.keep')}
        busy={reactivation.busy}
        error={reactivation.error && <ErrorAlert error={reactivation.error as RequestError} title={t('agency.changeFailed')} />}
        onConfirm={() => reactivation.run()}
      >
        <p>{t('operatorReview.reactivateText')}</p>
      </ConfirmDialog>
    </>
  );
}

export function OperatorReview() {
  const { t } = useI18n();
  const { operatorId = '' } = useParams();
  return (
    <Loaded
      id={`admin-operator-${operatorId}`}
      load={() => api.getAdminOperator!(operatorId)}
      title={t('operatorReview.loadFailed')}
    >
      {(review: Review, { setData }) => <ReviewPage key={review.id} review={review} setReview={setData} />}
    </Loaded>
  );
}
