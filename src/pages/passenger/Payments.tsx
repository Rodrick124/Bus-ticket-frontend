import { Download, Printer, ReceiptText } from 'lucide-react';
import { Link, useParams } from 'react-router';
import { api } from '../../api/index.js';
import { EmptyState } from '../../components/common/EmptyState.tsx';
import { RecordTag, Tag } from '../../components/common/Tag.tsx';
import {
  Alert, LoadError, Loading, Pagination, PriceSummary,
} from '../../components/ui.jsx';
import { config } from '../../config.ts';
import { canPayOnline, isOverdue } from '../../domain/booking.ts';
import { bookingUpdates } from '../../domain/liveUpdates.ts';
import {
  useAction, useLoad, useMediaQuery, usePaging, useTitle,
} from '../../hooks.js';
import { downloadTicketPdf } from '../../services/ticketPdf.ts';
import { useI18n } from '../../state/language.tsx';
import type { Booking, PaymentRecord } from '../../types/domain.ts';
import { Loaded, PageHeading, Panel } from '../agency/shared.jsx';

const PAGE_SIZE = 10;

function RefundTag({ refund }: { refund: PaymentRecord['refund'] }) {
  const { t } = useI18n();
  if (!refund) return null;
  return (
    <Tag tone={refund === 'due' ? 'waiting' : 'quiet'}>
      {t(refund === 'due' ? 'paymentState.refundDue' : 'paymentState.refunded')}
    </Tag>
  );
}

function ToPay({ bookings }: { bookings: Booking[] }) {
  const { t, formatMoney, formatDateTime } = useI18n();
  const due = bookings
    .filter((booking) => booking.status === 'reserved' && !booking.tripCancelled)
    .sort((a, b) => (a.paymentDeadline ?? '').localeCompare(b.paymentDeadline ?? ''));
  const total = due.reduce((sum, booking) => sum + booking.total, 0);

  function describe(booking: Booking) {
    const agency = booking.trip.agency.name;
    if (!booking.paymentDeadline) return t('account.payAgencyAnytime', { agency });
    return t(isOverdue(booking) ? 'account.deadlineWas' : 'account.payAgency', {
      agency, date: formatDateTime(booking.paymentDeadline),
    });
  }

  return (
    <Panel
      title={t('account.toPay')}
      className="mb-6"
      action={due.length > 0 && (
        <p className="font-semibold tabular-nums">
          {t('account.toPaySummary', { count: due.length, total: formatMoney(total) })}
        </p>
      )}
    >
      {!due.length && <p className="p-5 text-ink-soft">{t('account.nothingToPay')}</p>}
      {due.length > 0 && (
        <ul className="divide-y divide-line">
          {due.map((booking) => (
            <li
              key={booking.reference}
              className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-4"
            >
              <div className="min-w-0">
                <Link className="link" to={`/bookings/${booking.reference}`}>
                  {t('trip.route', { from: booking.trip.from.name, to: booking.trip.to.name })}
                  {', '}<span className="reference">{booking.reference}</span>
                </Link>
                <p className="text-sm text-ink-soft">{describe(booking)}</p>
              </div>
              <div className="flex flex-wrap items-center gap-4">
                <span className="font-semibold tabular-nums">{formatMoney(booking.total)}</span>
                {canPayOnline(booking) && (
                  <Link
                    className="button button-accent min-h-11 px-4 py-2 text-sm"
                    to={`/bookings/${booking.reference}/pay`}
                    aria-label={`${t('booking.payNow')} ${booking.reference}`}
                  >
                    {t('booking.payNow')}
                  </Link>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function ReceiptLink({ id, reference, className }: {
  id: string; reference: string; className: string;
}) {
  const { t } = useI18n();
  return (
    <Link
      className={className}
      to={`/passenger/payments/${id}`}
      aria-label={t('passenger.receiptLabel', { reference })}
    >
      <ReceiptText size={18} aria-hidden="true" />
      {t('passenger.receipt')}
    </Link>
  );
}

function PaymentRow({ payment }: { payment: PaymentRecord }) {
  const { t, rich, formatMoney, formatDateTime } = useI18n();
  const {
    id, reference, transaction, method, amount, status, createdAt, refund, booking,
  } = payment;
  const facts: [string, string][] = [
    [t('passenger.transaction'), transaction ?? t('passenger.noNumber')],
    [t('passenger.method'), t(`paymentBy.${method}`)],
    [t('passenger.paymentDate'), formatDateTime(createdAt)],
  ];
  return (
    <li className="px-5 py-4">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
        <div className="min-w-0">
          <p className="text-lg font-semibold tabular-nums">{formatMoney(amount)}</p>
          <p className="text-sm text-ink-soft">
            {t('trip.route', { from: booking.trip.from.name, to: booking.trip.to.name })}
            {', '}
            {rich('account.reference', { reference }, {
              ref: (text) => (
                <Link className="link reference" to={`/bookings/${reference}`}>{text}</Link>
              ),
            })}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <RecordTag status={status} />
          <RefundTag refund={refund} />
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <dl className="grid flex-1 basis-72 grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-3">
          {facts.map(([label, value]) => (
            <div key={label} className="min-w-0">
              <dt className="text-sm text-ink-soft">{label}</dt>
              <dd className="font-medium break-words">{value}</dd>
            </div>
          ))}
        </dl>
        {status === 'successful' && (
          <ReceiptLink
            id={id}
            reference={reference}
            className="button button-quiet min-h-11 px-4 py-2 text-sm"
          />
        )}
      </div>
    </li>
  );
}

function PaymentTable({ payments }: { payments: PaymentRecord[] }) {
  const { t, formatMoney, formatDateTime } = useI18n();
  const heading = 'px-4 py-3 text-left text-sm font-medium text-ink-soft first:pl-5 last:pr-5';
  const cell = 'px-4 py-3 first:pl-5 last:pr-5';
  return (
    <div className="overflow-x-auto">
      <table className="w-full">
        <caption className="sr-only">{t('passenger.history')}</caption>
        <thead className="border-b border-line">
          <tr>
            <th scope="col" className={heading}>{t('passenger.transaction')}</th>
            <th scope="col" className={heading}>{t('passenger.route')}</th>
            <th scope="col" className={heading}>{t('passenger.paymentDate')}</th>
            <th scope="col" className={heading}>{t('passenger.method')}</th>
            <th scope="col" className={`${heading} text-right`}>{t('passenger.amount')}</th>
            <th scope="col" className={heading}>{t('ticket.payment')}</th>
            <th scope="col" className={heading}><span className="sr-only">{t('passenger.receipt')}</span></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {payments.map(({
            id, reference, transaction, method, amount, status, createdAt, refund, booking,
          }) => (
            <tr key={id}>
              <th scope="row" className={`${cell} text-left font-medium`}>
                {transaction ?? t('passenger.noNumber')}
              </th>
              <td className={cell}>
                {t('trip.route', { from: booking.trip.from.name, to: booking.trip.to.name })}
                <Link className="link reference block w-fit text-sm" to={`/bookings/${reference}`}>
                  {reference}
                </Link>
              </td>
              <td className={cell}>{formatDateTime(createdAt)}</td>
              <td className={cell}>{t(`paymentBy.${method}`)}</td>
              <td className={`${cell} text-right font-semibold whitespace-nowrap tabular-nums`}>
                {formatMoney(amount)}
              </td>
              <td className={cell}>
                <div className="flex flex-wrap gap-1">
                  <RecordTag status={status} />
                  <RefundTag refund={refund} />
                </div>
              </td>
              <td className={cell}>
                {status === 'successful' && (
                  <ReceiptLink
                    id={id}
                    reference={reference}
                    className="link inline-flex min-h-9 items-center gap-1.5"
                  />
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function History({ payments }: { payments: PaymentRecord[] }) {
  const { t } = useI18n();
  const isWide = useMediaQuery('(min-width: 80rem)');
  const {
    shown, page, pageCount, changePage, listRef,
  } = usePaging(payments, PAGE_SIZE);
  return (
    <div ref={listRef} tabIndex={-1} className="focus:outline-none">
      <Panel
        title={t('passenger.history')}
        action={(
          <p className="text-ink-soft">{t('count.payments', { count: payments.length })}</p>
        )}
      >
        {isWide
          ? <PaymentTable payments={shown} />
          : (
            <ul className="divide-y divide-line">
              {shown.map((payment) => <PaymentRow key={payment.id} payment={payment} />)}
            </ul>
          )}
      </Panel>
      {pageCount > 1 && (
        <Pagination page={page} pageCount={pageCount} onChange={changePage} label={t('passenger.history')} />
      )}
    </div>
  );
}

async function loadPayments() {
  const [bookings, payments] = await Promise.all([api.listBookings!(), api.listPayments!()]);
  return { bookings, payments };
}

export function Payments() {
  const { t } = useI18n();
  return (
    <>
      <PageHeading title={t('account.payments')} />
      <Loaded id="payments-page" live={bookingUpdates} load={loadPayments} title={t('account.paymentsFailed')}>
        {(data) => {
          const { bookings, payments } = data as {
            bookings: Booking[]; payments: PaymentRecord[];
          };
          return (
            <>
              <ToPay bookings={bookings} />
              {payments.length > 0
                ? <History payments={payments} />
                : (
                  <EmptyState title={t('account.noneRecorded')}>
                    <p>{t(config.payOnline ? 'passenger.paymentsIntro' : 'passenger.paymentsIntroCash')}</p>
                  </EmptyState>
                )}
            </>
          );
        }}
      </Loaded>
    </>
  );
}

function ReceiptCard({ payment }: { payment: PaymentRecord }) {
  const {
    t, formatMoney, formatDateTime, seatMessage, tripLine,
  } = useI18n();
  const { booking, refund } = payment;
  const { trip, seats } = booking;
  const route = tripLine(trip);
  const number = payment.transaction ?? payment.reference;
  const facts = [
    { label: t('passenger.paidBy'), value: booking.contact.name },
    { label: t('passenger.method'), value: t(`paymentBy.${payment.method}`) },
    { label: t('passenger.paymentDate'), value: formatDateTime(payment.paidAt) },
    { label: t('booking.reference'), value: payment.reference },
    { label: t('trip.departure'), value: formatDateTime(trip.departure) },
    { label: t('seat.label', { count: seats.length }), value: seatMessage('seat.list', seats) },
    ...(refund ? [{
      label: t('passenger.refund'),
      value: t(refund === 'due' ? 'paymentState.refundDue' : 'paymentState.refunded'),
    }] : []),
  ];
  const downloading = useAction(() => downloadTicketPdf({
    fileName: `${number}.pdf`,
    title: t('passenger.receipt'),
    subtitle: route,
    reference: { label: t('passenger.transaction'), value: number },
    lines: [...facts, { label: t('passenger.amountPaid'), value: formatMoney(payment.amount) }],
    qr: null,
    footer: config.preview ? [t('share.preview')] : [],
  }));

  return (
    <>
      <section className="card p-5 sm:p-8" aria-label={t('passenger.receipt')}>
        <div className="mb-6 flex flex-wrap items-start justify-between gap-4 border-b border-line pb-6">
          <div>
            <p className="text-sm text-ink-soft">{t('passenger.transaction')}</p>
            <p className="text-xl font-semibold break-all">{number}</p>
          </div>
          <img
            src="/brand/transpohub-horizontal-color.svg"
            alt={config.productName}
            width="1280"
            height="256"
            className="h-7 w-auto"
          />
        </div>
        {config.preview && <p className="mb-5 font-semibold">{t('share.preview')}</p>}
        <p className="mb-5 text-lg">{route}</p>
        <dl className="mb-7 grid gap-x-6 gap-y-4 sm:grid-cols-2">
          {facts.map(({ label, value }) => (
            <div key={label} className="min-w-0">
              <dt className="text-sm text-ink-soft">{label}</dt>
              <dd className="font-medium break-words">{value}</dd>
            </div>
          ))}
        </dl>
        <PriceSummary
          seatCount={seats.length}
          subtotal={booking.subtotal}
          fee={booking.fee}
          total={payment.amount}
        />
      </section>
      <div className="mt-6 flex flex-wrap gap-3 print:hidden">
        <button
          type="button"
          className="button"
          disabled={downloading.busy}
          onClick={() => downloading.run()}
        >
          <Download size={18} aria-hidden="true" />
          {t('passenger.downloadReceipt')}
        </button>
        <button type="button" className="button button-soft" onClick={() => window.print()}>
          <Printer size={18} aria-hidden="true" />
          {t('booking.print')}
        </button>
        <Link className="button button-quiet" to="/passenger/payments">
          {t('passenger.backToPayments')}
        </Link>
      </div>
      {downloading.error && (
        <div className="mt-4">
          <Alert title={t('booking.pdfFailed')}><p>{t('booking.pdfFailedText')}</p></Alert>
        </div>
      )}
    </>
  );
}

export function Receipt() {
  const { t } = useI18n();
  useTitle(t('passenger.receipt'));
  const { paymentId } = useParams();
  const {
    data, loading, error, reload,
  } = useLoad(`payment-${paymentId}`, () => api.getPaymentRecord!(paymentId!));
  const payment = data as PaymentRecord | undefined;
  return (
    <div className="mx-auto max-w-[48rem]">
      <h1 className="mb-6 text-2xl">{t('passenger.receipt')}</h1>
      {loading && <Loading />}
      {error && <LoadError error={error} onRetry={reload} />}
      {payment && (payment.status === 'successful'
        ? <ReceiptCard payment={payment} />
        : (
          <EmptyState
            title={t('passenger.noReceipt')}
            action={(
              <Link className="button" to="/passenger/payments">
                {t('passenger.backToPayments')}
              </Link>
            )}
          />
        ))}
    </div>
  );
}
