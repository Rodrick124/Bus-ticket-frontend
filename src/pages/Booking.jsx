import {
  CalendarCheck, CircleAlert, CreditCard, Download, IdCard, Printer, Search, Share2, Wallet,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useMemo, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { toast } from 'sonner';
import { api } from '../api/index.js';
import { MiniBus } from '../components/BusPlan.jsx';
import { BookingSteps } from '../components/BookingSteps.tsx';
import { CancelledTrip } from '../components/CancelledTrip.jsx';
import { ConfirmDialog } from '../components/modals/ConfirmDialog.tsx';
import { PassBanner, PassHeading, TripPass } from '../components/TripPass.jsx';
import {
  Alert, ErrorAlert, LoadError, Loading, PriceSummary, StatusTag,
} from '../components/ui.jsx';
import { config } from '../config.ts';
import {
  canPayOnline, canTravelerCancel, holdsSeats, isOverdue, isTicket,
} from '../domain/booking.ts';
import { buildSeats, layoutFor } from '../domain/layouts.ts';
import { useAction, useLoad, useTitle } from '../hooks.js';
import { downloadTicketPdf } from '../services/ticketPdf.ts';
import { useI18n } from '../state/language.tsx';

function Heading({ booking, isNew }) {
  const {
    t, rich, formatMoney, formatDateTime,
  } = useI18n();
  const { status, paymentDeadline, paidAt, trip } = booking;
  const count = booking.seats.length;
  const total = formatMoney(booking.total);
  const deadline = formatDateTime(paymentDeadline);

  if (booking.tripCancelled) {
    return (
      <PassHeading tone="ended" title={t('booking.tripCancelledTitle')}>
        <p>
          {status === 'cancelled' && paidAt && !booking.refundedAt
            ? t('booking.refundPending', { agency: trip.agency.name, total })
            : t('booking.tripCancelledText', { agency: trip.agency.name })}
        </p>
      </PassHeading>
    );
  }
  // The server keeps these seats while it checks for a payment made before the deadline.
  if (isOverdue(booking)) {
    return (
      <PassHeading tone="waiting" title={t('booking.dueTitle')}>
        <p>{rich('booking.overdue', { count, date: deadline })}</p>
      </PassHeading>
    );
  }
  if (status === 'reserved') {
    return (
      <PassHeading tone={isNew ? 'done' : 'waiting'} title={t('booking.dueTitle')}>
        {isNew && (
          <p role="status" className="font-semibold text-brand-deep">
            {t('booking.reserved', { count })}
          </p>
        )}
        <p>
          {paymentDeadline
            ? rich('booking.payToKeep', { count, total, date: deadline })
            : rich('booking.payAtAgency', { total })}
        </p>
      </PassHeading>
    );
  }
  if (status === 'paid') {
    const date = formatDateTime(paidAt);
    return (
      <PassHeading tone="done" title={t('booking.paidTitle')}>
        <p>
          {booking.paymentMethod
            ? t('booking.paidOnline', {
              method: t(`paymentMethod.${booking.paymentMethod}`), total, date,
            })
            : t('booking.received', { agency: trip.agency.name, total, date })}
        </p>
      </PassHeading>
    );
  }
  const isExpired = status === 'expired';
  return (
    <PassHeading
      tone="ended"
      title={isExpired ? t('booking.expiredTitle') : t('booking.cancelledTitle')}
    >
      <p>{t(isExpired ? 'booking.expiredText' : 'booking.released', { count })}</p>
    </PassHeading>
  );
}

function QrStub({ reference, ticket }) {
  const { t } = useI18n();
  return (
    <>
      <div id="booking-qr" className="rounded-2xl border border-line bg-white p-4">
        <QRCodeSVG
          value={reference}
          size={160}
          fgColor="#0b4f3c"
          title={t('booking.qrTitle', { reference })}
        />
      </div>
      <div className="text-center">
        <h2 className="text-base">{t(ticket ? 'ticket.show' : 'booking.showAtAgency')}</h2>
        <p className="mt-1 text-sm text-ink-soft">
          {t(ticket ? 'ticket.qrText' : 'booking.qrText')}
        </p>
      </div>
    </>
  );
}

function EndedStub() {
  const { t } = useI18n();
  return (
    <div className="text-center">
      <CircleAlert size={32} strokeWidth={1.5} className="mx-auto mb-3" aria-hidden="true" />
      <h2 className="text-base">{t('booking.inactive')}</h2>
      <p className="mt-1 text-sm text-ink-soft">{t('booking.inactiveText')}</p>
    </div>
  );
}

/** Share the details, or copy them if this browser can't share. Returns true if it copied them. */
async function shareBooking(title, text) {
  if (!navigator.share) {
    await navigator.clipboard.writeText(text);
    return true;
  }
  try {
    await navigator.share({ title, text });
  } catch (error) {
    // The traveler closed the share menu, so nothing went wrong.
    if (error.name !== 'AbortError') throw error;
  }
  return false;
}

/** What the PDF says: the same facts as the page, without the contact details. */
function usePdf(booking) {
  const {
    t, formatMoney, formatDateTime, describeSeats,
  } = useI18n();
  return () => {
    const { trip, seats, passengers } = booking;
    const ticket = isTicket(booking);
    const layout = layoutFor(trip);
    const people = passengers?.map(({ seat, name }) => `${seat} – ${name}`).join(', ');
    return downloadTicketPdf({
      fileName: `${booking.reference}.pdf`,
      title: t(ticket ? 'ticket.title' : 'booking.dueTitle'),
      subtitle: t('trip.routeWith', {
        from: trip.from.name,
        to: trip.to.name,
        agency: trip.agency.name,
        class: t(`tripClass.${trip.travelClass}`),
      }),
      reference: { label: t('booking.reference'), value: booking.reference },
      lines: [
        { label: t('trip.departure'), value: formatDateTime(trip.departure) },
        ...(trip.boarding ? [{ label: t('tripDetails.boarding'), value: trip.boarding.name }] : []),
        { label: t('seat.label', { count: seats.length }), value: describeSeats(layout, seats) },
        ...(people ? [{ label: t('ticket.passengers'), value: people }] : []),
        { label: t('price.total'), value: formatMoney(booking.total) },
        {
          label: t('ticket.payment'),
          value: ticket
            ? t('share.paid')
            : t('share.due', {
              total: formatMoney(booking.total), date: formatDateTime(booking.paymentDeadline),
            }),
        },
      ],
      qr: document.querySelector('#booking-qr svg'),
      footer: [
        ...(config.preview ? [t('share.preview')] : []),
        t(ticket ? 'ticket.qrText' : 'booking.qrText'),
      ],
    });
  };
}

function Actions({ booking }) {
  const { t, shareText } = useI18n();
  const [copied, setCopied] = useState(false);
  const sharing = useAction(async () => {
    setCopied(false);
    setCopied(await shareBooking(t('booking.shareTitle'), shareText(booking)));
  });
  const makePdf = usePdf(booking);
  const downloading = useAction(makePdf);

  return (
    <div className="my-6 print:hidden">
      <div className="flex flex-wrap gap-3 [&>*]:flex-1 [&>*]:basis-44">
        {canPayOnline(booking) && (
          <Link className="button button-accent" to={`/bookings/${booking.reference}/pay`}>
            <CreditCard size={18} aria-hidden="true" />
            {t('booking.payNow')}
          </Link>
        )}
        {holdsSeats(booking.status)
          ? (
            <>
              <button
                type="button"
                className="button"
                disabled={downloading.busy}
                onClick={() => downloading.run()}
              >
                <Download size={18} aria-hidden="true" />
                {t(isTicket(booking) ? 'ticket.download' : 'booking.downloadPdf')}
              </button>
              <button type="button" className="button button-soft" onClick={() => window.print()}>
                <Printer size={18} aria-hidden="true" />
                {t('booking.print')}
              </button>
              <button
                type="button"
                className="button button-soft"
                disabled={sharing.busy}
                onClick={() => sharing.run()}
              >
                <Share2 size={18} aria-hidden="true" />
                {t('booking.share')}
              </button>
            </>
          )
          : (
            <Link className="button" to="/">
              <Search size={18} aria-hidden="true" />
              {t('common.searchTrip')}
            </Link>
          )}
        <Link className="button button-quiet" to="/bookings">
          <CalendarCheck size={18} aria-hidden="true" />
          {t('common.goToBookings')}
        </Link>
      </div>
      <p role="status" className="mt-2 text-center font-semibold text-brand-deep">
        {copied && t('booking.copied')}
      </p>
      {sharing.error && (
        <Alert title={t('booking.shareFailed')}>
          <p>{t('booking.shareFailedText')}</p>
        </Alert>
      )}
      {downloading.error && (
        <Alert title={t('booking.pdfFailed')}>
          <p>{t('booking.pdfFailedText')}</p>
        </Alert>
      )}
    </div>
  );
}
function Banner({ booking }) {
  const { t, localized } = useI18n();
  const { status, trip } = booking;
  if (booking.tripCancelled) return null;
  const bannerLink = 'button bg-white/15 hover:bg-white/25 w-full sm:w-auto print:hidden';
  if (status === 'reserved' && !isOverdue(booking)) {
    return (
      <PassBanner
        icon={Wallet}
        title={t('booking.howToPay')}
        action={<Link className={bannerLink} to="/payments">{t('booking.viewPayments')}</Link>}
      >
        {t('booking.payOnlineOr')} {localized(trip.agency.paymentInstructions)}
      </PassBanner>
    );
  }
  if (status === 'paid') {
    return (
      <PassBanner
        icon={IdCard}
        title={t('booking.beforeBoarding')}
        action={<Link className={bannerLink} to="/help">{t('booking.getHelp')}</Link>}
      >
        {t('booking.beforeBoardingText')}
      </PassBanner>
    );
  }
  return null;
}

function CancelBooking({ booking, onChange }) {
  const { t, seatMessage } = useI18n();
  const [open, setOpen] = useState(false);
  const cancelling = useAction(async () => {
    const cancelled = await api.cancelBooking(booking.reference);
    toast.success(t('booking.cancelDone', { reference: cancelled.reference }));
    onChange(cancelled);
  });

  return (
    <>
      <button
        type="button"
        className="button button-quiet"
        onClick={() => {
          cancelling.clearError();
          setOpen(true);
        }}
      >
        {t('booking.cancel')}
      </button>
      <ConfirmDialog
        open={open}
        onClose={() => setOpen(false)}
        title={t('booking.cancelTitle')}
        confirmLabel={t('booking.cancel')}
        busyLabel={t('booking.cancelling')}
        cancelLabel={t('booking.keep')}
        busy={cancelling.busy}
        onConfirm={cancelling.run}
        error={cancelling.error
          && <ErrorAlert error={cancelling.error} title={t('booking.cancelUnconfirmed')} />}
      >
        <p>{seatMessage('booking.cancelText', booking.seats)}</p>
      </ConfirmDialog>
    </>
  );
}

export function Booking() {
  const {
    t, rich, formatMoney, formatDateTime, seatMessage, describeSeats,
  } = useI18n();
  const { reference } = useParams();
  const { state } = useLocation();
  const { data: booking, loading, error, reload, setData } = useLoad(
    reference, () => api.getBooking(reference), { refresh: true },
  );
  // A saved copy can go out of date, so it shows when this status was loaded.
  const checkedAt = useMemo(() => new Date().toISOString(), [booking]);
  useTitle(t('booking.pageTitle', { reference }));

  if (loading) {
    return <div className="wrap"><Loading>{t('booking.loading')}</Loading></div>;
  }
  if (error) {
    return (
      <div className="wrap">
        <LoadError error={error} onRetry={reload} heading={t('booking.title')} />
      </div>
    );
  }

  const { trip, seats, contact, status } = booking;
  const layout = layoutFor(trip);
  // Only worth listing when someone other than the lead passenger travels.
  const passengerList = booking.passengers?.some(({ name }) => name !== contact.name)
    ? booking.passengers.map(({ seat, name }) => `${seat} – ${name}`).join(', ')
    : null;
  const isActive = holdsSeats(status);
  const planSeats = buildSeats(layout).map((seat) => ({
    ...seat,
    status: isActive && !booking.needsSeats && seats.includes(seat.id) ? 'yours' : 'taken',
  }));

  return (
    <div className="wrap max-w-[58rem] py-10 lg:py-14 print:py-4">
      {(state?.isNew || state?.paid) && <div className="mb-8"><BookingSteps current="done" /></div>}
      <Heading booking={booking} isNew={state?.isNew} />
      <TripPass
        trip={trip}
        label={t(isTicket(booking) ? 'ticket.reference' : 'booking.reference')}
        value={booking.reference}
        valueStyle="reference"
        tag={<StatusTag status={status} />}
        fields={[
          [t('booking.passenger'), contact.name],
          ...(passengerList ? [[t('ticket.passengers'), passengerList]] : []),
          [t('trip.agency'), trip.agency.name],
          [t('trip.departure'), formatDateTime(trip.departure)],
          [t('trip.class'), t(`tripClass.${trip.travelClass}`)],
          [
            t('seat.label', { count: seats.length }),
            booking.needsSeats ? t('booking.seatsPending') : describeSeats(layout, seats),
          ],
          [t('price.total'), formatMoney(booking.total)],
        ]}
      >
        {isActive
          ? <QrStub reference={booking.reference} ticket={isTicket(booking)} />
          : <EndedStub />}
      </TripPass>
      <p className="hidden print:my-4 print:block">
        {t('booking.checkedAt', { date: formatDateTime(checkedAt) })}
      </p>
      {booking.needsSeats && <p className="mt-4 font-semibold">{t('booking.busChanged')}</p>}
      {booking.tripCancelled && isActive && <CancelledTrip booking={booking} onChange={setData} />}
      <Actions booking={booking} />
      <Banner booking={booking} />

      <div className="mt-6 grid items-start gap-6 md:grid-cols-2 print:hidden">
        <section className="card p-5 sm:p-8" aria-labelledby="plan-title">
          <h2 id="plan-title" className="text-xl">{seatMessage('seat.list', seats)}</h2>
          <p className="mt-1 text-sm text-ink-soft">{t('booking.frontOnRight')}</p>
          <MiniBus layout={layout} seats={planSeats} className="mt-5 h-auto w-full" />
        </section>
        <section className="card p-5 sm:p-8" aria-labelledby="details-title">
          <h2 id="details-title" className="mb-4 text-xl">{t('booking.priceAndContact')}</h2>
          <PriceSummary
            seatCount={seats.length}
            subtotal={booking.subtotal}
            fee={booking.fee}
            total={booking.total}
          />
          <p className="mt-5 text-sm text-ink-soft">{t('booking.contact')}</p>
          <p className="break-words">{contact.phone}<br />{contact.email}</p>
          <div className="mt-6 grid gap-5">
            {canTravelerCancel(booking) && !booking.tripCancelled && (
              <div><CancelBooking booking={booking} onChange={setData} /></div>
            )}
            {status === 'paid' && !booking.tripCancelled && (
              <p>
                {rich('booking.cancelPaid', {}, {
                  link: (text) => <Link className="link" to="/help#contact">{text}</Link>,
                })}
              </p>
            )}

          </div>
        </section>
      </div>
    </div>
  );
}
