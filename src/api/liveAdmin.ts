// Payments and refunds of every company, for administrators.
import { bookingsApi } from '../services/bookings.api.ts';
import { operatorsApi } from '../services/operators.api.ts';
import { paymentsApi } from '../services/payments.api.ts';
import type { PaymentView, RefundView } from '../types/api.ts';
import type {
  AdminPayment, AdminPaymentState, AdminRefund, Page, PaymentSearch, RefundSearch,
} from '../types/admin.ts';
import { METHOD } from './liveBooking.ts';
import { methodOf, toRefund } from './liveCounter.ts';
import { everyPage, optional } from './liveHelpers.ts';
import { currentViewer } from './liveViewer.ts';

/** Fewer than on other pages, because each row can need a request for its booking. */
const MONEY_PAGE = 10;

/** The companies that sell or have sold tickets, by name. */
export async function listCompanies(
  { onlyApproved = false } = {},
): Promise<{ id: string; name: string }[]> {
  return (await everyPage((query) => operatorsApi.list(query)))
    .filter(({ status }) => status === 'approved' || (status === 'suspended' && !onlyApproved))
    .map(({ id, name }) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

interface BookingFacts { reference: string; company: string; customer: string }
let known: { viewer?: string; bookings: Map<string, BookingFacts> } = { bookings: new Map() };

/**
 * Payments and refunds only have the booking's ID, so each booking is a request of its own. The
 * answers are kept while the same person is signed in, because pages load again every minute.
 */
async function factsOf(ids: string[]) {
  const viewer = currentViewer()?.id;
  if (known.viewer !== viewer) known = { viewer, bookings: new Map() };
  const { bookings } = known;
  await Promise.all([...new Set(ids)].filter((id) => !bookings.has(id)).map(async (id) => {
    const view = await optional(bookingsApi.get(id));
    if (view) {
      bookings.set(id, {
        reference: view.reference,
        company: view.trip.operatorName ?? '',
        customer: view.contact.fullName,
      });
    }
  }));
  return (id: string): BookingFacts =>
    bookings.get(id) ?? { reference: '', company: '', customer: '' };
}

export function paymentState(status: PaymentView['status']): AdminPaymentState {
  if (status === 'initiated') return 'pending';
  return status === 'partially_refunded' ? 'partlyRefunded' : status;
}

const PAYMENT_STATUS: Record<AdminPaymentState, PaymentView['status']> = {
  successful: 'successful',
  pending: 'pending',
  failed: 'failed',
  cancelled: 'cancelled',
  partlyRefunded: 'partially_refunded',
  refunded: 'refunded',
};

const toPayment = (view: PaymentView, facts: BookingFacts): AdminPayment => ({
  id: view.id,
  reference: view.reference,
  amount: view.amount,
  method: methodOf(view.method),
  state: paymentState(view.status),
  phone: view.payerPhone ?? '',
  failure: view.failureReason ?? '',
  isLate: view.settlement === 'refund_due',
  createdAt: view.createdAt,
  booking: facts,
});

/** Newest first. */
export async function searchPayments({
  reference, state, method, company, from, to, page,
}: PaymentSearch): Promise<Page<AdminPayment>> {
  const serverMethod = Object.entries(METHOD)
    .find(([id]) => method && methodOf(id as PaymentView['method']) === method)?.[0];
  const { items, meta } = await paymentsApi.list({
    page,
    limit: MONEY_PAGE,
    ...(reference.trim() && { reference: reference.trim() }),
    ...(state && { status: PAYMENT_STATUS[state] }),
    ...(serverMethod && { method: serverMethod as PaymentView['method'] }),
    ...(company && { operator: company }),
    ...(from && { dateFrom: from }),
    ...(to && { dateTo: to }),
  });
  const factsFor = await factsOf(items.map((item) => item.bookingId));
  return {
    items: items.map((item) => toPayment(item, factsFor(item.bookingId))),
    total: meta.total,
    page: meta.page,
    pageCount: meta.totalPages,
  };
}

/** Asks the payment provider what became of a payment that is still open. */
export async function checkPayment(id: string): Promise<AdminPaymentState> {
  return paymentState((await paymentsApi.verify(id)).status);
}

const REFUND_STATUS = {
  payout: 'awaiting_payout', failed: 'failed', underway: 'processing', done: 'successful',
} as const;

const toAdminRefund = (view: RefundView, facts: BookingFacts): AdminRefund => ({
  ...toRefund(view),
  reference: view.reference ?? '',
  method: view.method ? methodOf(view.method) : 'cash',
  reason: view.reason ?? 'manual',
  createdAt: view.createdAt ?? '',
  booking: facts,
});

/** Those still to be paid start with the customer who has waited longest. */
export async function searchRefunds({
  state, company, page,
}: RefundSearch): Promise<Page<AdminRefund>> {
  const { items, meta } = await paymentsApi.listRefunds({
    page,
    limit: MONEY_PAGE,
    sort: state === 'payout' || state === 'failed' ? 'createdAt' : '-createdAt',
    ...(state !== 'all' && { status: REFUND_STATUS[state] }),
    ...(company && { operator: company }),
  });
  const factsFor = await factsOf(items.map((item) => item.bookingId));
  return {
    items: items.map((item) => toAdminRefund(item, factsFor(item.bookingId))),
    total: meta.total,
    page: meta.page,
    pageCount: meta.totalPages,
  };
}

/** The booking a refund is for. */
export const getRefundBooking = async (id: string) => (await paymentsApi.getRefund(id)).bookingId;

export async function countFailedRefunds() {
  return (await paymentsApi.listRefunds({ status: 'failed', limit: 1 })).meta.total;
}
