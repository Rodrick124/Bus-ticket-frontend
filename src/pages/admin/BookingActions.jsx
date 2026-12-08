import { useState } from 'react';
import { api } from '../../api/index.js';
import { Field } from '../../components/ui.jsx';
import { useI18n } from '../../state/language.jsx';
import { Payment, Reservation } from '../agency/Reservation.jsx';
import { Panel, Problem, useChange } from '../agency/shared.jsx';

function Reverse({ booking, onChange }) {
  const { t } = useI18n();
  const [reason, setReason] = useState('');
  const [received, setReceived] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const reversing = useChange(
    () => api.reversePayment(booking.reference, { reason, received }),
    onChange,
  );
  return (
    <Panel title={t('admin.reverse')}>
      <div className="grid gap-4 p-5">
        <p className="text-sm">{t('admin.reverseText')}</p>
        <label className="flex min-h-11 items-center gap-3">
          <input
            type="checkbox"
            className="size-5 flex-none"
            checked={received}
            onChange={(event) => setReceived(event.target.checked)}
          />
          {t('admin.moneyReceived')}
        </label>
        <Field
          label={t('agency.reason')}
          value={reason}
          error={reversing.errors.reason}
          onChange={(event) => setReason(event.target.value)}
        />
        <Problem error={reversing.error} />
        {confirming && <p role="status" className="font-semibold">{t('admin.confirmReverse')}</p>}
        <button
          type="button"
          className="button button-quiet"
          disabled={reversing.busy}
          onClick={() => {
            if (confirming) reversing.run();
            setConfirming(!confirming);
          }}
        >
          {confirming ? t('admin.yesReverse') : t('admin.reverse')}
        </button>
      </div>
    </Panel>
  );
}

function Refund({ booking, onChange }) {
  const { t, formatMoney } = useI18n();
  const [receipt, setReceipt] = useState('');
  const refunding = useChange(() => api.markRefunded(booking.reference, { receipt }), onChange);
  return (
    <Panel title={t('admin.refund')}>
      <form
        noValidate
        className="grid gap-4 p-5"
        onSubmit={(event) => {
          event.preventDefault();
          refunding.run();
        }}
      >
        <p>{t('admin.refundText', { total: formatMoney(booking.total) })}</p>
        <Field
          label={t('admin.refundReceipt')}
          autoComplete="off"
          value={receipt}
          error={refunding.errors.receipt}
          onChange={(event) => setReceipt(event.target.value)}
        />
        <Problem error={refunding.error} />
        <button type="submit" className="button" disabled={refunding.busy}>
          {t('admin.markRefunded')}
        </button>
      </form>
    </Panel>
  );
}

function Actions({ booking, onChange }) {
  const { t } = useI18n();
  return (
    <>
      {booking.status === 'paid' && <Reverse booking={booking} onChange={onChange} />}
      {booking.refundDue && <Refund booking={booking} onChange={onChange} />}
      {booking.status === 'expired' && !booking.lateHandled && (
        <div className="grid gap-3">
          <p className="text-sm">{t('admin.lateText')}</p>
          <Payment
            admin
            booking={booking}
            onChange={onChange}
            title={t('admin.latePayment')}
            submit={api.handleLatePayment}
          />
        </div>
      )}
    </>
  );
}

export function AdminBooking() {
  return <Reservation admin Extra={Actions} />;
}
