// Where a payment provider sends the passenger back to. It finds the payment and opens its status.
import { Link, Navigate, useSearchParams } from 'react-router';
import { api } from '../api/index.js';
import { LoadError, Loading } from '../components/ui.jsx';
import { useLoad, useTitle } from '../hooks.js';
import { useI18n } from '../state/language.tsx';
import type { Payment } from '../types/domain.ts';

export function PaymentReturn() {
  const { t } = useI18n();
  useTitle(t('pay.title'));
  const [params] = useSearchParams();
  const reference = params.get('reference');
  const { data, error, reload } = useLoad(
    reference && `payment-return-${reference}`, () => api.findPayment!(reference!),
  );
  const payment = data as Payment | undefined;

  if (!reference) return <Navigate to="/passenger/payments" replace />;
  if (payment) {
    return <Navigate to={`/bookings/${payment.reference}/pay?payment=${payment.id}`} replace />;
  }
  return (
    <div className="wrap max-w-[48rem] py-8 lg:py-10">
      {error
        ? (
          <>
            <LoadError error={error} onRetry={reload} heading={t('pay.title')} title={t('pay.statusFailed')} />
            <Link className="link" to="/passenger/payments">{t('booking.viewPayments')}</Link>
          </>
        )
        : <Loading>{t('pay.checking')}</Loading>}
    </div>
  );
}
