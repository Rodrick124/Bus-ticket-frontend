// What a passenger can do with a booking. Shared by the booking page and the passenger dashboard.
import { Download } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { toast } from 'sonner';
import { api } from '../api/index.js';
import { config } from '../config.ts';
import { isTicket } from '../domain/booking.ts';
import { layoutFor } from '../domain/layouts.ts';
import { useAction } from '../hooks.js';
import { downloadTicketPdf } from '../services/ticketPdf.ts';
import { useI18n } from '../state/language.tsx';
import type { Booking } from '../types/domain.ts';
import { ConfirmDialog } from './modals/ConfirmDialog.tsx';
import { Alert, ErrorAlert } from './ui.jsx';

/**
 * Holds only the reference, never personal details. A ticket from the backend has its own `code`,
 * signed so that nobody can make one up.
 */
export function BookingQr({ reference, code, size = 160 }: {
  reference: string; code?: string | null; size?: number;
}) {
  const { t } = useI18n();
  return (
    <QRCodeSVG
      value={code || reference}
      size={size}
      fgColor="#0b4f3c"
      title={t('booking.qrTitle', { reference })}
    />
  );
}

/** What the PDF says: the same facts as the booking page, without the contact details. */
function usePdf() {
  const {
    t, formatMoney, formatDateTime, describeSeats, tripLine,
  } = useI18n();
  return (booking: Booking, qr: SVGSVGElement | null) => {
    const { trip, seats, passengers } = booking;
    const ticket = isTicket(booking);
    const layout = layoutFor(trip);
    const people = passengers?.map(({ seat, name }) => `${seat} – ${name}`).join(', ');
    return downloadTicketPdf({
      fileName: `${booking.reference}.pdf`,
      title: t(ticket ? 'ticket.title' : 'booking.dueTitle'),
      subtitle: tripLine(trip),
      reference: { label: t('booking.reference'), value: booking.reference },
      lines: [
        ...(ticket && booking.ticket
          ? [{ label: t('ticket.number'), value: booking.ticket.number }] : []),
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
      qr,
      footer: [
        ...(config.preview ? [t('share.preview')] : []),
        t(ticket ? 'ticket.qrText' : 'booking.qrText'),
      ],
    });
  };
}

/** The button makes the file in the browser, with its own copy of the QR code. */
export function DownloadBooking({
  booking, className = 'button', describe = false,
}: {
  booking: Booking;
  className?: string;
  /** Adds the reference to the button's name, for lists with several of these buttons. */
  describe?: boolean;
}) {
  const { t } = useI18n();
  const qr = useRef<HTMLSpanElement>(null);
  const [detailed, setDetailed] = useState<Booking | null>(null);
  const makePdf = usePdf();
  const downloading = useAction(async () => {
    let current = booking;
    // Lists come without the ticket's code, so get it before drawing the QR code.
    if (config.live && isTicket(booking) && !booking.ticket) {
      current = await api.getBooking!(booking.reference) as Booking;
      flushSync(() => setDetailed(current));
    }
    await makePdf(current, qr.current?.querySelector('svg') ?? null);
  });
  const { reference, ticket } = detailed ?? booking;
  const label = t(isTicket(booking) ? 'ticket.download' : 'booking.downloadPdf');
  return (
    <>
      <button
        type="button"
        className={className}
        aria-label={describe ? `${label} ${booking.reference}` : undefined}
        disabled={downloading.busy}
        onClick={() => downloading.run()}
      >
        <Download size={18} aria-hidden="true" />
        {label}
      </button>
      <span ref={qr} hidden><BookingQr reference={reference} code={ticket?.code} /></span>
      {downloading.error && (
        <Alert title={t('booking.pdfFailed')}>
          <p>{t('booking.pdfFailedText')}</p>
        </Alert>
      )}
    </>
  );
}

/** Show it only when `canTravelerCancel` allows it. */
export function CancelBooking({
  booking, onChange, className = 'button button-quiet', describe = false,
}: {
  booking: Booking;
  onChange: (booking: Booking) => void;
  className?: string;
  describe?: boolean;
}) {
  const { t, seatMessage, formatMoney } = useI18n();
  const [open, setOpen] = useState(false);
  const cancelling = useAction(async () => {
    const cancelled = await api.cancelBooking!(booking.reference) as Booking;
    toast.success(t('booking.cancelDone', { reference: cancelled.reference }));
    setOpen(false);
    onChange(cancelled);
  });

  return (
    <>
      <button
        type="button"
        className={className}
        aria-label={describe ? `${t('booking.cancel')} ${booking.reference}` : undefined}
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
        {booking.status === 'paid' && (
          <p className="mt-3 font-semibold">
            {booking.refundIfCancelled
              ? t('booking.cancelRefund', {
                amount: formatMoney(booking.refundIfCancelled), total: formatMoney(booking.total),
              })
              : t('booking.cancelNoRefund', { total: formatMoney(booking.total) })}
          </p>
        )}
      </ConfirmDialog>
    </>
  );
}
