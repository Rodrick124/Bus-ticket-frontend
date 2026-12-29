// A notification about a refund has only the refund's ID. The refund is paid out on the page of its
// booking, so this address leads there.
import { Navigate, useParams } from 'react-router';
import { api } from '../../api/index.js';
import { Loaded } from '../agency/shared.jsx';

export function RefundLink() {
  const { refundId = '' } = useParams();
  return (
    <Loaded id={`refund-${refundId}`} load={() => api.getRefundBooking(refundId)}>
      {(bookingId: string) => <Navigate to={`/operator/reservations/${bookingId}`} replace />}
    </Loaded>
  );
}
