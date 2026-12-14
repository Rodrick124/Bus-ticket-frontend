import {
  CalendarCheck, CircleAlert, Download, IdCard, Search, Share2, Wallet,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useMemo, useRef, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { api } from '../api/index.js';
import { MiniBus } from '../components/BusPlan.jsx';
import { CancelledTrip } from '../components/CancelledTrip.jsx';
import { PassBanner, PassHeading, TripPass } from '../components/TripPass.jsx';
import {
  Alert, ErrorAlert, LoadError, Loading, PreviewTool, PriceSummary, StatusTag,
} from '../components/ui.jsx';
import { canTravelerCancel, holdsSeats, isOverdue } from '../domain/booking.js';
import { buildSeats, layoutFor } from '../domain/layouts.js';
import { useAction, useLoad, useTitle } from '../hooks.js';
import { useI18n } from '../state/language.jsx';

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
        <p>{t('booking.received', { agency: trip.agency.name, total, date })}</p>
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

function QrStub({ reference }) {
  const { t } = useI18n();
  return (
    <>
      <div className="rounded-2xl border border-line bg-white p-4">
        <QRCodeSVG
          value={reference}
          size={160}
          fgColor="#0b4f3c"
          title={t('booking.qrTitle', { reference })}
        />
      </div>
      <div className="text-center">
        <h2 className="text-base">{t('booking.showAtAgency')}</h2>
        <p className="mt-1 text-sm text-ink-soft">
          {t('booking.qrText')}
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

function Actions({ booking }) {
  const { t, shareText } = useI18n();
  const [copied, setCopied] = useState(false);
  const sharing = useAction(async () => {
    setCopied(false);
    setCopied(await shareBooking(t('booking.shareTitle'), shareText(booking)));
  });

  return (
    <div className="my-6 print:hidden">
      <div className="grid gap-3 sm:grid-cols-3 sm:gap-5">
        {holdsSeats(booking.status)
          ? (
            <>
              <button type="button" className="button" onClick={() => window.print()}>
                <Download size={18} aria-hidden="true" />
                {t('booking.savePdf')}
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
            <Link className="button sm:col-span-2" to="/">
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
        {localized(trip.agency.paymentInstructions)} {t('booking.notOnline')}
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
  const dialogRef = useRef(null);
  const cancelling = useAction(async () => {
    onChange(await api.cancelBooking(booking.reference));
  });

  return (
    <>
      <button
        type="button"
        className="button button-quiet"
        onClick={() => {
          cancelling.clearError();
          dialogRef.current.showModal();
        }}
      >
        {t('booking.cancel')}
      </button>
      <dialog ref={dialogRef} aria-labelledby="cancel-title">
        <h2 id="cancel-title" className="text-xl">{t('booking.cancelTitle')}</h2>
        <p className="my-4">
          {seatMessage('booking.cancelText', booking.seats)}
        </p>
        {cancelling.error && (
          <div className="mb-4">
            <ErrorAlert error={cancelling.error} title={t('booking.cancelUnconfirmed')} />
          </div>
        )}
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            className="button"
            disabled={cancelling.busy}
            onClick={cancelling.run}
          >
            {cancelling.busy ? t('booking.cancelling') : t('booking.cancel')}
          </button>
          <button
            type="button"
            className="button button-quiet"
            onClick={() => dialogRef.current.close()}
          >
            {t('booking.keep')}
          </button>
        </div>
      </dialog>
    </>
  );
}

function MarkPaid({ booking, onChange }) {
  const { t } = useI18n();
  const marking = useAction(async () => {
    onChange(await api.previewMarkPaid(booking.reference));
  });
  return (
    <PreviewTool>
      <p className="my-2">{t('booking.markPaidText')}</p>
      {marking.error && (
        <p role="alert" className="mb-2 font-semibold">{t('booking.markPaidFailed')}</p>
      )}
      <button
        type="button"
        className="button button-quiet"
        disabled={marking.busy}
        onClick={marking.run}
      >
        {t('booking.markPaid')}
      </button>
    </PreviewTool>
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
  const isActive = holdsSeats(status);
  const planSeats = buildSeats(layout).map((seat) => ({
    ...seat,
    status: isActive && !booking.needsSeats && seats.includes(seat.id) ? 'yours' : 'taken',
  }));

  return (
    <div className="wrap max-w-[58rem] py-10 lg:py-14 print:py-4">
      <Heading booking={booking} isNew={state?.isNew} />
      <TripPass
        trip={trip}
        label={t('booking.reference')}
        value={booking.reference}
        valueStyle="reference"
        tag={<StatusTag status={status} />}
        fields={[
          [t('booking.passenger'), contact.name],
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
        {isActive ? <QrStub reference={booking.reference} /> : <EndedStub />}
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
            {status === 'reserved' && !booking.tripCancelled && <MarkPaid booking={booking} onChange={setData} />}
          </div>
        </section>
      </div>
    </div>
  );
}
