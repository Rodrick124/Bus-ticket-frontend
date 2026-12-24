import { Printer } from 'lucide-react';
import { useState } from 'react';
import { flushSync } from 'react-dom';
import { Link } from 'react-router';
import { api } from '../../api/index.js';
import { BookingQr, DownloadBooking } from '../../components/BookingActions.tsx';
import { EmptyState } from '../../components/common/EmptyState.tsx';
import { Tag } from '../../components/common/Tag.tsx';
import { TripTimeline } from '../../components/TripCard.jsx';
import { tripPhase } from '../../domain/booking.ts';
import { myBookingUpdates } from '../../domain/liveUpdates.ts';
import { useI18n } from '../../state/language.tsx';
import type { Booking } from '../../types/domain.ts';
import { Loaded, PageHeading } from '../agency/shared.jsx';
import { SearchLink } from './Trips.tsx';

function TicketCard({
  booking, hiddenInPrint, onPrint,
}: { booking: Booking; hiddenInPrint: boolean; onPrint: () => void }) {
  const { t, seatMessage, agencyLine } = useI18n();
  const {
    trip, seats, reference, contact, ticket,
  } = booking;
  const isValid = tripPhase(booking) !== 'completed';
  const people = booking.passengers?.map(({ name }) => name).filter(Boolean) ?? [];
  const names = [...new Set(people.length ? people : [contact.name])].join(', ');
  return (
    <li className={`card trip-pass ${hiddenInPrint ? 'print:hidden' : ''}`}>
      <div className="min-w-0 p-5 sm:p-6">
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-lg">
              {t('trip.route', { from: trip.from.name, to: trip.to.name })}
            </h3>
            <p className="text-sm text-ink-soft">
              {agencyLine(trip)}
            </p>
          </div>
          <Tag tone={isValid ? 'good' : 'quiet'}>
            {t(isValid ? 'passenger.ticketValid' : 'passenger.ticketPast')}
          </Tag>
        </div>
        <TripTimeline trip={trip} />
        <dl className="mt-5 grid gap-x-6 gap-y-3 sm:grid-cols-2">
          <div>
            <dt className="text-sm text-ink-soft">{t('ticket.passengers')}</dt>
            <dd className="font-medium break-words">{names}</dd>
          </div>
          <div>
            <dt className="text-sm text-ink-soft">{t(ticket ? 'booking.reference' : 'ticket.reference')}</dt>
            <dd className="reference font-medium">{reference}</dd>
          </div>
          {ticket && (
            <div>
              <dt className="text-sm text-ink-soft">{t('ticket.number')}</dt>
              <dd className="reference font-medium">{ticket.number}</dd>
            </div>
          )}
        </dl>
        <p className="mt-3 font-medium">{seatMessage('seat.list', seats)}</p>
        <div className="mt-5 flex flex-wrap gap-3 print:hidden">
          <DownloadBooking booking={booking} describe className="button min-h-11 px-4 py-2 text-sm" />
          <button
            type="button"
            className="button button-soft min-h-11 px-4 py-2 text-sm"
            aria-label={`${t('booking.print')} ${reference}`}
            onClick={onPrint}
          >
            <Printer size={18} aria-hidden="true" />
            {t('booking.print')}
          </button>
          <Link
            className="button button-quiet min-h-11 px-4 py-2 text-sm"
            to={`/bookings/${reference}`}
            aria-label={t('passenger.viewTicketLabel', { reference })}
          >
            {t('passenger.viewTicket')}
          </Link>
        </div>
      </div>
      <div className="trip-pass-stub">
        {/* A finished trip's code is kept faded, so nobody shows it at the bus by mistake. */}
        <div className={`rounded-2xl border border-line bg-white p-3 ${isValid ? '' : 'opacity-40'}`}>
          <BookingQr reference={reference} code={ticket?.code} size={136} />
        </div>
        <p className="text-center text-sm text-ink-soft">
          {t(isValid ? 'ticket.show' : 'passenger.ticketPastText')}
        </p>
      </div>
    </li>
  );
}

function TicketList({ tickets }: { tickets: Booking[] }) {
  const { t } = useI18n();
  const [printing, setPrinting] = useState<string | null>(null);
  const isValid = (booking: Booking) => tripPhase(booking) !== 'completed';
  const groups = [
    {
      id: 'valid',
      title: t('passenger.ticketsReady'),
      items: tickets.filter(isValid)
        .sort((a, b) => a.trip.departure.localeCompare(b.trip.departure)),
    },
    {
      id: 'past',
      title: t('passenger.ticketsPast'),
      items: tickets.filter((booking) => !isValid(booking))
        .sort((a, b) => b.trip.departure.localeCompare(a.trip.departure)),
    },
  ].filter(({ items }) => items.length);

  /** Print one ticket: hide the others first, then show them again. */
  function print(reference: string) {
    flushSync(() => setPrinting(reference));
    window.print();
    setPrinting(null);
  }

  return groups.map(({ id, title, items }) => (
    <section key={id} className="mb-8" aria-labelledby={`tickets-${id}`}>
      <h2 id={`tickets-${id}`} className="mb-3 text-xl print:hidden">{title}</h2>
      <ul className="grid gap-5">
        {items.map((booking) => (
          <TicketCard
            key={booking.reference}
            booking={booking}
            hiddenInPrint={printing !== null && printing !== booking.reference}
            onPrint={() => print(booking.reference)}
          />
        ))}
      </ul>
    </section>
  ));
}

export function Tickets() {
  const { t } = useI18n();
  return (
    <>
      <PageHeading title={t('passenger.tickets')}>
        <div className="print:hidden"><SearchLink /></div>
      </PageHeading>
      <Loaded id="tickets" live={myBookingUpdates} load={api.listTickets!} title={t('passenger.ticketsFailed')}>
        {(data) => {
          const tickets = data as Booking[];
          if (tickets.length) return <TicketList tickets={tickets} />;
          return (
            <EmptyState
              title={t('passenger.noTickets')}
              action={<Link className="link" to="/passenger/trips">{t('passenger.goToTrips')}</Link>}
            >
              <p>{t('passenger.noTicketsText')}</p>
            </EmptyState>
          );
        }}
      </Loaded>
    </>
  );
}
