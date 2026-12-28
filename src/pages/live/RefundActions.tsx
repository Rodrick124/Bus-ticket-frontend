// What staff do with one refund: say that the money was given back, or ask the provider again.
import { useState } from 'react';
import { toast } from 'sonner';
import { api } from '../../api/index.js';
import { ConfirmDialog } from '../../components/modals/ConfirmDialog.tsx';
import { useAction } from '../../hooks.js';
import { useI18n } from '../../state/language.tsx';
import type { StaffRefund } from '../../types/operations.ts';
import { Problem } from '../agency/shared.jsx';
import { smallButton } from './shared.tsx';

/** `name` says which refund it is, for screen readers on a page with several. */
export function RefundActions({
  refund, customer, name, onDone,
}: {
  refund: StaffRefund; customer: string; name: string; onDone: () => Promise<void>;
}) {
  const { t, formatMoney } = useI18n();
  const [open, setOpen] = useState(false);
  const amount = formatMoney(refund.amount);
  const paidLabel = t(refund.inCash ? 'reservations.payOut' : 'refundAdmin.returned');
  const finishing = useAction(async () => {
    await api.finishRefund(refund.id);
    toast.success(t('reservations.refundDone'));
    setOpen(false);
    await onDone();
  });
  const retrying = useAction(async () => {
    const { state } = await api.retryRefund(refund.id);
    if (state === 'failed') toast.error(t('refundAdmin.failedAgain'));
    else toast.success(t('refundAdmin.sentAgain'));
    await onDone();
  });
  if (refund.state === 'failed') {
    return (
      <div className="grid gap-2">
        <button
          type="button"
          className={smallButton}
          disabled={retrying.busy}
          aria-label={`${t('refundAdmin.retry')}, ${name}`}
          onClick={() => retrying.run()}
        >
          {t('refundAdmin.retry')}
        </button>
        <Problem error={retrying.error} />
      </div>
    );
  }
  if (refund.state !== 'payout') return null;
  return (
    <>
      <button
        type="button"
        className={smallButton}
        aria-label={`${paidLabel}, ${name}`}
        onClick={() => {
          finishing.clearError();
          setOpen(true);
        }}
      >
        {paidLabel}
      </button>
      <ConfirmDialog
        open={open}
        onClose={() => setOpen(false)}
        title={t(refund.inCash ? 'reservations.payOutTitle' : 'refundAdmin.returnedTitle', { amount })}
        confirmLabel={t(refund.inCash ? 'reservations.payOutYes' : 'refundAdmin.returnedYes')}
        cancelLabel={t('reservations.cashNo')}
        busy={finishing.busy}
        error={<Problem error={finishing.error} />}
        onConfirm={() => finishing.run()}
      >
        <p>{t(refund.inCash ? 'reservations.payOutText' : 'refundAdmin.returnedText', { name: customer })}</p>
      </ConfirmDialog>
    </>
  );
}
