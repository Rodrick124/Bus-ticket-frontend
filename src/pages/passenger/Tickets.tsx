import { Printer } from 'lucide-react';
import { useState } from 'react';
import { flushSync } from 'react-dom';
import { Link } from 'react-router';
import { api } from '../../api/index.js';
import { BookingQr, DownloadBooking } from '../../components/BookingActions.tsx';
import { EmptyState } from '../../components/common/EmptyState.tsx';
import { Tag } from '../../components/common/Tag.tsx';
import { Pagination } from '../../components/ui.jsx';
import { TripTimeline } from '../../components/TripCard.jsx';
import { tripPhase } from '../../domain/booking.ts';
import { myBookingUpdates } from '../../domain/liveUpdates.ts';
import { usePaging } from '../../hooks.js';
import { useI18n } from '../../state/language.tsx';
import type { Booking } from '../../types/domain.ts';
import { Loaded, PageHeading, Panel } from '../agency/shared.jsx';
import { SearchLink } from './Trips.tsx';

const PAGE_SIZE = 10;
const small = 'min-h-11 px-3 py-2 text-sm';

function TicketCard({
  booking, hiddenInPrint, onPrint,
}: { booking: Booking; hiddenInPrint: boolean; onPrint: () => void }) {
  const { t, agencyLine } = useI18n();
  const {
    trip, seats, reference, contact, ticket,
  } = booking;
  const people = booking.passengers?.map(({ name }) => name).filter(Boolean) ?? [];
  const names = [...new Set(people.length ? people : [contact.name])].join(', ');
  return (
    <li className={`card trip-pass trip-pass-small ${hiddenInPrint ? 'print:hidden' : ''}`}>
      <div className="@container min-w-0 p-5 sm:p-6">
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-lg">
              {t('trip.route', { from: trip.from.name, to: trip.to.name })}
            </h3>
            <p className="text-sm text-ink-soft">
              {agencyLine(trip)}
            </p>
          </div>
          <Tag tone="good">{t('passenger.ticketValid')}</Tag>
        </div>
        <TripTimeline trip={trip} />
        <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
          <div>
            <dt className="text-ink-soft">{t('ticket.passengers')}</dt>
            <dd className="font-medium break-words">{names}</dd>
          </div>
          <div>
            <dt className="text-ink-soft">{t('seat.label', { count: seats.length })}</dt>
            <dd className="font-medium">{seats.join(', ')}</dd>
          </div>
          <div>
            <dt className="text-ink-soft">{t(ticket ? 'booking.reference' : 'ticket.reference')}</dt>
            <dd className="reference font-medium">{reference}</dd>
          </div>
          {ticket && (
            <div>
              <dt className="text-ink-soft">{t('ticket.number')}</dt>
              <dd className="reference font-medium">{ticket.number}</dd>
            </div>
          )}
        </dl>
        <div className="mt-5 grid grid-cols-2 gap-2 @md:flex print:hidden">
          <DownloadBooking booking={booking} describe className={`button col-span-2 ${small}`} />
          <button
            type="button"
            className={`button button-soft ${small}`}
            aria-label={`${t('booking.print')} ${reference}`}
            onClick={onPrint}
          >
            <Printer size={18} aria-hidden="true" />
            {t('booking.print')}
          </button>
          <Link
            className={`button button-quiet ${small}`}
            to={`/bookings/${reference}`}
            aria-label={t('passenger.viewTicketLabel', { reference })}
          >
            {t('passenger.viewTicket')}
          </Link>
        </div>
      </div>
      <div className="trip-pass-stub">
        <div className="rounded-2xl border border-line bg-white p-3">
          <BookingQr reference={reference} code={ticket?.code} size={136} />
        </div>
        <p className="text-center text-sm text-ink-soft">{t('ticket.show')}</p>
      </div>
    </li>
  );
}

/** Finished trips take one line each, without the QR code, so nobody shows it by mistake. */
function PastTickets({ tickets }: { tickets: Booking[] }) {
  const { t, formatDateTime, seatMessage } = useI18n();
  const {
    shown, page, pageCount, changePage, listRef,
  } = usePaging(tickets, PAGE_SIZE);
  return (
    <div ref={listRef} tabIndex={-1} className="focus:outline-none print:hidden">
      <Panel title={t('passenger.ticketsPast')}>
        <ul className="divide-y divide-line">
          {shown.map((booking) => {
            const { trip, seats, reference } = booking;
            return (
              <li
                key={reference}
                className="grid items-center gap-x-6 gap-y-2 px-5 py-3 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_auto]"
              >
                <div className="min-w-0">
                  <h3 className="text-base">
                    {t('trip.route', { from: trip.from.name, to: trip.to.name })}
                  </h3>
                  <p className="text-sm text-ink-soft">{trip.agency.name}</p>
                </div>
                <div className="min-w-0 text-sm">
                  <p>{formatDateTime(trip.departure)}</p>
                  <p className="text-ink-soft">
                    <span className="reference">{reference}</span>
                    {' · '}{seatMessage('seat.list', seats)}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Link
                    className={`button button-quiet ${small}`}
                    to={`/bookings/${reference}`}
                    aria-label={t('passenger.viewTicketLabel', { reference })}
                  >
                    {t('passenger.viewTicket')}
                  </Link>
                  <DownloadBooking booking={booking} describe className={`button button-quiet ${small}`} />
                </div>
              </li>
            );
          })}
        </ul>
      </Panel>
      {pageCount > 1 && (
        <Pagination page={page} pageCount={pageCount} onChange={changePage} label={t('passenger.ticketsPast')} />
      )}
    </div>
  );
}

function TicketList({ tickets }: { tickets: Booking[] }) {
  const { t } = useI18n();
  const [printing, setPrinting] = useState<string | null>(null);
  const isValid = (booking: Booking) => tripPhase(booking) !== 'completed';
  const ready = tickets.filter(isValid)
    .sort((a, b) => a.trip.departure.localeCompare(b.trip.departure));
  const past = tickets.filter((booking) => !isValid(booking))
    .sort((a, b) => b.trip.departure.localeCompare(a.trip.departure));

  /** Print one ticket: hide the others first, then show them again. */
  function print(reference: string) {
    flushSync(() => setPrinting(reference));
    window.print();
    setPrinting(null);
  }

  return (
    <>
      {ready.length > 0 && (
        <section className="mb-8" aria-labelledby="tickets-valid">
          <h2 id="tickets-valid" className="mb-3 text-xl print:hidden">{t('passenger.ticketsReady')}</h2>
          <ul className="grid gap-4 xl:grid-cols-2 print:grid-cols-1">
            {ready.map((booking) => (
              <TicketCard
                key={booking.reference}
                booking={booking}
                hiddenInPrint={printing !== null && printing !== booking.reference}
                onPrint={() => print(booking.reference)}
              />
            ))}
          </ul>
        </section>
      )}
      {past.length > 0 && <PastTickets tickets={past} />}
    </>
  );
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
