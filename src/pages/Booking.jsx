import {
  CalendarCheck, CircleAlert, Download, IdCard, Search, Share2, Wallet,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useMemo, useRef, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { api } from '../api/index.js';
import { MiniBus } from '../components/BusPlan.jsx';
import { PassBanner, PassHeading, TripPass } from '../components/TripPass.jsx';
import {
  Alert, LoadError, Loading, PreviewTool, PriceSummary, StatusTag,
} from '../components/ui.jsx';
import {
  canTravelerCancel, formatMoney, holdsSeats, seatList, shareText,
} from '../domain/booking.js';
import { buildSeats, describeSeats, layouts } from '../domain/layouts.js';
import { formatDateTime } from '../domain/time.js';
import { useAction, useLoad, useTitle } from '../hooks.js';

function Heading({ booking, isNew }) {
  const { status, seats, total, paymentDeadline, paidAt, trip } = booking;
  const isOne = seats.length === 1;

  if (status === 'reserved') {
    return (
      <PassHeading tone={isNew ? 'done' : 'waiting'} title="Reservation – payment due">
        {isNew && (
          <p role="status" className="font-semibold text-brand-deep">
            {isOne ? 'Your seat is reserved.' : 'Your seats are reserved.'}
          </p>
        )}
        <p>
          Pay <strong className="text-ink">{formatMoney(total)}</strong> by{' '}
          <strong className="text-ink">{formatDateTime(paymentDeadline)}</strong> to keep your{' '}
          {isOne ? 'seat' : 'seats'}.
        </p>
      </PassHeading>
    );
  }
  if (status === 'paid') {
    return (
      <PassHeading tone="done" title="Booking confirmed">
        <p>
          {trip.agency.name} received {formatMoney(total)}. The payment was recorded on{' '}
          {formatDateTime(paidAt)}.
        </p>
      </PassHeading>
    );
  }
  return (
    <PassHeading
      tone="ended"
      title={status === 'expired' ? 'Reservation expired' : 'Reservation cancelled'}
    >
      <p>
        {status === 'expired' && 'The payment deadline passed. '}
        Your {isOne ? 'seat has' : 'seats have'} been released.
      </p>
    </PassHeading>
  );
}

function QrStub({ reference }) {
  return (
    <>
      <div className="rounded-2xl border border-line bg-white p-4">
        <QRCodeSVG
          value={reference}
          size={160}
          fgColor="#06245a"
          title={`QR code for booking reference ${reference}`}
        />
      </div>
      <div className="text-center">
        <h2 className="text-base">Show at the agency</h2>
        <p className="mt-1 text-sm text-ink-soft">
          This code contains only your reference. It does not prove payment or let you board.
        </p>
      </div>
    </>
  );
}

function EndedStub() {
  return (
    <div className="text-center">
      <CircleAlert size={32} strokeWidth={1.5} className="mx-auto mb-3" aria-hidden="true" />
      <h2 className="text-base">No longer active</h2>
      <p className="mt-1 text-sm text-ink-soft">You can’t use this reference to travel.</p>
    </div>
  );
}

/** Share the details, or copy them if this browser can't share. */
async function shareBooking(booking) {
  const text = shareText(booking);
  if (!navigator.share) {
    await navigator.clipboard.writeText(text);
    return 'Reservation details copied';
  }
  try {
    await navigator.share({ title: 'Bus reservation', text });
  } catch (error) {
    // The traveler closed the share menu, so nothing went wrong.
    if (error.name !== 'AbortError') throw error;
  }
  return '';
}

function Actions({ booking }) {
  const [message, setMessage] = useState('');
  const sharing = useAction(async () => {
    setMessage('');
    setMessage(await shareBooking(booking));
  });

  return (
    <div className="my-6 print:hidden">
      <div className="grid gap-3 sm:grid-cols-3 sm:gap-5">
        {holdsSeats(booking.status)
          ? (
            <>
              <button type="button" className="button" onClick={() => window.print()}>
                <Download size={18} aria-hidden="true" />
                Save as PDF
              </button>
              <button
                type="button"
                className="button button-soft"
                disabled={sharing.busy}
                onClick={() => sharing.run()}
              >
                <Share2 size={18} aria-hidden="true" />
                Share details
              </button>
            </>
          )
          : (
            <Link className="button sm:col-span-2" to="/">
              <Search size={18} aria-hidden="true" />
              Search for a trip
            </Link>
          )}
        <Link className="button button-quiet" to="/bookings">
          <CalendarCheck size={18} aria-hidden="true" />
          Go to My bookings
        </Link>
      </div>
      <p role="status" className="mt-2 text-center font-semibold text-brand-deep">{message}</p>
      {sharing.error && (
        <Alert title="The details were not shared">
          <p>Copy your booking reference from this page instead.</p>
        </Alert>
      )}
    </div>
  );
}

function Banner({ booking }) {
  const { status, trip } = booking;
  const bannerLink = 'button bg-white/15 hover:bg-white/25 w-full sm:w-auto print:hidden';
  if (status === 'reserved') {
    return (
      <PassBanner
        icon={Wallet}
        title="How to pay"
        action={<Link className={bannerLink} to="/payments">View payments</Link>}
      >
        {trip.agency.paymentInstructions} You can’t pay online.
      </PassBanner>
    );
  }
  if (status === 'paid') {
    return (
      <PassBanner
        icon={IdCard}
        title="Before you board"
        action={<Link className={bannerLink} to="/help">Get help</Link>}
      >
        Give the agency your reference. They check it against their passenger list. This page is not
        a boarding pass.
      </PassBanner>
    );
  }
  return null;
}

function CancelBooking({ booking, onChange }) {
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
        Cancel booking
      </button>
      <dialog ref={dialogRef} aria-labelledby="cancel-title">
        <h2 id="cancel-title" className="text-xl">Cancel this booking?</h2>
        <p className="my-4">
          {seatList(booking.seats)} will be released for other travelers. You can’t undo this.
        </p>
        {cancelling.error && (
          <div className="mb-4">
            <Alert title={cancelling.error.code
              ? cancelling.error.message
              : 'We could not confirm the cancellation. Check your connection, then try again.'}
            />
          </div>
        )}
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            className="button"
            disabled={cancelling.busy}
            onClick={cancelling.run}
          >
            {cancelling.busy ? 'Cancelling…' : 'Cancel booking'}
          </button>
          <button
            type="button"
            className="button button-quiet"
            onClick={() => dialogRef.current.close()}
          >
            Keep booking
          </button>
        </div>
      </dialog>
    </>
  );
}

function MarkPaid({ booking, onChange }) {
  const marking = useAction(async () => {
    onChange(await api.previewMarkPaid(booking.reference));
  });
  return (
    <PreviewTool>
      <p className="my-2">Staff will record payments. Use this to see the paid version.</p>
      {marking.error && <p role="alert" className="mb-2 font-semibold">{marking.error.message}</p>}
      <button
        type="button"
        className="button button-quiet"
        disabled={marking.busy}
        onClick={marking.run}
      >
        Mark as paid
      </button>
    </PreviewTool>
  );
}

export function Booking() {
  const { reference } = useParams();
  const { state } = useLocation();
  const { data: booking, loading, error, reload, setData } = useLoad(
    reference, () => api.getBooking(reference),
  );
  // A saved copy can go out of date, so it shows when this status was loaded.
  const checkedAt = useMemo(() => new Date().toISOString(), [booking]);
  useTitle(`Booking ${reference}`);

  if (loading) return <div className="wrap"><Loading>Loading your booking</Loading></div>;
  if (error) {
    return (
      <div className="wrap">
        <LoadError error={error} onRetry={reload} heading="Booking" />
      </div>
    );
  }

  const { trip, seats, contact, status } = booking;
  const layout = layouts[trip.layoutId];
  const isActive = holdsSeats(status);
  const planSeats = buildSeats(layout).map((seat) => ({
    ...seat, status: isActive && seats.includes(seat.id) ? 'yours' : 'taken',
  }));

  return (
    <div className="wrap max-w-[58rem] py-10 lg:py-14 print:py-4">
      <Heading booking={booking} isNew={state?.isNew} />
      <TripPass
        trip={trip}
        label="Booking reference"
        value={booking.reference}
        valueStyle="reference"
        tag={<StatusTag status={status} />}
        fields={[
          ['Lead passenger', contact.name],
          ['Agency', trip.agency.name],
          ['Departure', formatDateTime(trip.departure)],
          ['Class', trip.travelClass],
          [seats.length === 1 ? 'Seat' : 'Seats', describeSeats(layout, seats)],
          ['Total', formatMoney(booking.total)],
        ]}
      >
        {isActive ? <QrStub reference={booking.reference} /> : <EndedStub />}
      </TripPass>
      <p className="hidden print:my-4 print:block">
        Status checked on {formatDateTime(checkedAt)}. It may have changed, so check your booking
        online before you travel.
      </p>
      <Actions booking={booking} />
      <Banner booking={booking} />

      <div className="mt-6 grid items-start gap-6 md:grid-cols-2 print:hidden">
        <section className="card p-5 sm:p-8" aria-labelledby="plan-title">
          <h2 id="plan-title" className="text-xl">{seatList(seats)}</h2>
          <p className="mt-1 text-sm text-ink-soft">The front of the bus is on the right.</p>
          <MiniBus layout={layout} seats={planSeats} className="mt-5 h-auto w-full" />
        </section>
        <section className="card p-5 sm:p-8" aria-labelledby="details-title">
          <h2 id="details-title" className="mb-4 text-xl">Price and contact</h2>
          <PriceSummary
            seatCount={seats.length}
            subtotal={booking.subtotal}
            fee={booking.fee}
            total={booking.total}
          />
          <p className="mt-5 text-sm text-ink-soft">Contact details</p>
          <p className="break-words">{contact.phone}<br />{contact.email}</p>
          <div className="mt-6 grid gap-5">
            {canTravelerCancel(booking) && (
              <div><CancelBooking booking={booking} onChange={setData} /></div>
            )}
            {status === 'paid' && (
              <p>
                To cancel a paid booking, <Link className="link" to="/help#contact">contact support</Link>.
              </p>
            )}
            {status === 'reserved' && <MarkPaid booking={booking} onChange={setData} />}
          </div>
        </section>
      </div>
    </div>
  );
}
