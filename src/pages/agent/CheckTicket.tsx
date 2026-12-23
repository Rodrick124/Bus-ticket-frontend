// Checking tickets at the bus door: scan the QR code or type the reference, see at once whether the
// passenger may board, and board them. Ticket agents and operator staff use it.
import {
  CircleCheck, CircleX, Clock, type LucideIcon,
} from 'lucide-react';
import {
  useEffect, useRef, useState, type FormEvent,
} from 'react';
import { Link } from 'react-router';
import { api } from '../../api/index.js';
import { QrScanner } from '../../components/QrScanner.tsx';
import { ErrorAlert, Field } from '../../components/ui.jsx';
import { config } from '../../config.ts';
import { can, PERMISSIONS } from '../../constants/permissions.ts';
import { formatTime, localDate } from '../../domain/time.ts';
import { useAction, useLoad } from '../../hooks.js';
import { useI18n } from '../../state/language.tsx';
import { useSession } from '../../state/session.tsx';
import type { TicketCheck } from '../../types/agent.ts';
import { PageHeading, Panel, useStaffBase } from '../agency/shared.jsx';

/** The backend gives the name of the route, and the demo the two cities. */
type DayTrip = { id: string; departure: string } & (
  { name: string } | { from: { name: string }; to: { name: string } });

const tones: Record<'yes' | 'wait' | 'no', { icon: LucideIcon; style: string }> = {
  yes: { icon: CircleCheck, style: 'border-success bg-success-pale' },
  wait: { icon: Clock, style: 'border-accent-deep bg-accent-pale' },
  no: { icon: CircleX, style: 'border-alert bg-alert-pale' },
};

function Result({
  check, busy, error, onBoard, onNext,
}: {
  check: TicketCheck;
  busy: boolean;
  error: { code?: string; message?: string } | null;
  onBoard: () => void;
  onNext: () => void;
}) {
  const {
    t, formatMoney, formatDateTime, seatMessage,
  } = useI18n();
  const base = useStaffBase();
  const heading = useRef<HTMLHeadingElement>(null);
  const { ticket, result } = check;
  // Screen reader users hear the answer straight away.
  useEffect(() => heading.current?.focus(), [check]);

  let tone: keyof typeof tones = 'no';
  let title = t('ticketCheck.refusedTitle');
  let text = result === 'too_early' && !check.opensAt
    ? t('checkResult.too_early_undated')
    : t(`checkResult.${result}`, { date: check.opensAt ? formatDateTime(check.opensAt) : '' });
  if (check.boardedNow) {
    tone = 'yes';
    title = t('ticketCheck.boardedTitle');
    text = t('ticketCheck.boardedText', { count: ticket?.seats.length ?? 1 });
  } else if (result === 'ok') {
    tone = 'yes';
    title = t('ticketCheck.validTitle');
  } else if (result === 'too_early') {
    tone = 'wait';
    title = t('ticketCheck.earlyTitle');
  }
  const { icon: Icon, style } = tones[tone];
  const names = ticket?.passengers.length
    ? ticket.passengers.map(({ seat, name }) => `${seat} – ${name}`).join(', ')
    : ticket?.passenger;

  let payment = '';
  if (ticket) {
    const total = formatMoney(ticket.total);
    if (!ticket.paid) payment = t('ticketCheck.unpaid', { total });
    // The backend does not tell staff how a ticket was paid.
    else if (config.live) payment = t('ticketCheck.paidTotal', { total });
    else {
      payment = t('ticketCheck.paidWith', {
        total, method: t(`paymentMethod.${ticket.paymentMethod ?? 'cash'}`),
      });
    }
  }

  return (
    <section className={`card mt-6 border-2 ${style}`} aria-labelledby="check-result">
      <div className="flex flex-wrap items-start gap-4 p-5 sm:p-6">
        <Icon size={44} strokeWidth={1.75} className="flex-none" aria-hidden="true" />
        <div className="min-w-0 flex-1 basis-60">
          <h2 id="check-result" ref={heading} tabIndex={-1} className="text-2xl">{title}</h2>
          <p className="mt-1 text-lg">{text}</p>
        </div>
      </div>
      {ticket && (
        <dl className="grid gap-4 border-t border-line bg-white p-5 sm:grid-cols-2 sm:p-6">
          {[
            [t('ticketCheck.passengers'), names],
            ...(ticket.number ? [[t('ticket.number'), ticket.number]] : []),
            // INTEGRATION PLACEHOLDER: the reservation pages only have the demo's bookings.
            [t('booking.reference'), config.live ? ticket.reference : (
              <Link key="reference" className="link reference" to={`${base}/reservations/${ticket.reference}`}>
                {ticket.reference}
              </Link>
            )],
            [t('agency.trip'), `${t('trip.route', { from: ticket.trip.from.name, to: ticket.trip.to.name })} · ${ticket.trip.agencyName}`],
            [t('trip.departure'), formatDateTime(ticket.trip.departure)],
            [t('seat.label', { count: ticket.seats.length }), seatMessage('seat.list', ticket.seats)],
            [t('ticket.payment'), payment],
            [t('ticketCheck.boarding'), ticket.boardedAt
              ? t('ticketCheck.boardedAt', { date: formatDateTime(ticket.boardedAt) })
              : t('ticketCheck.notBoarded')],
          ].map(([name, value]) => (
            <div key={String(name)} className="min-w-0">
              <dt className="text-sm text-ink-soft">{name}</dt>
              <dd className="font-semibold break-words">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      <div className="flex flex-wrap gap-3 border-t border-line bg-white p-5 sm:px-6">
        {check.canBoard && ticket && (
          <button type="button" className="button" disabled={busy} onClick={onBoard}>
            {t('ticketCheck.board', { count: ticket.seats.length })}
          </button>
        )}
        <button type="button" className="button button-quiet" onClick={onNext}>
          {t('ticketCheck.next')}
        </button>
        {error && <ErrorAlert error={error} title={t('ticketCheck.boardFailed')} />}
      </div>
    </section>
  );
}

/** The backend finds tickets by their number, and the demo by the booking reference. */
const texts = config.live ? {
  intro: 'ticketCheck.numberIntro',
  type: 'ticketCheck.typeNumber',
  code: 'ticket.number',
  hint: 'ticketCheck.numberHint',
} : {
  intro: 'ticketCheck.intro',
  type: 'ticketCheck.type',
  code: 'ticketCheck.code',
  hint: 'ticketCheck.codeHint',
};

export function CheckTicket() {
  const { t } = useI18n();
  const { user } = useSession();
  // The backend lists departures for managers only, so agents check without choosing one.
  const canChoose = !config.live || can(user, PERMISSIONS.TRIPS_MANAGE);
  const trips = useLoad(
    canChoose ? `boarding-${localDate()}` : null, () => api.listBoardingTrips!(),
  ) as { data: DayTrip[] | undefined };
  const [tripId, setTripId] = useState('');
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState('');
  const [check, setCheck] = useState<TicketCheck | null>(null);
  const checked = useRef('');
  const input = useRef<HTMLInputElement>(null);
  const checking = useAction(async (value: string) => {
    setCheck(null);
    checked.current = value;
    setCheck(await api.verifyTicket!(value, tripId) as TicketCheck);
  });
  const boarding = useAction(async () => {
    setCheck(await api.boardTicket!(checked.current, tripId) as TicketCheck);
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    const value = code.trim();
    setCodeError(value ? '' : 'ticketCode');
    if (value) checking.run(value);
  }

  function next() {
    setCheck(null);
    setCode('');
    boarding.clearError();
    input.current?.focus();
  }

  const nameOf = (trip: DayTrip) => ('name' in trip
    ? trip.name : t('trip.route', { from: trip.from.name, to: trip.to.name }));
  return (
    <>
      <PageHeading title={t('ticketCheck.title')} />
      <p className="mb-5 max-w-2xl text-ink-soft">{t(texts.intro)}</p>
      {canChoose && (
        <div className="mb-6 max-w-md">
          <Field
            as="select"
            label={t('ticketCheck.boardingFor')}
            value={tripId}
            onChange={(event: { target: { value: string } }) => {
              setTripId(event.target.value);
              setCheck(null);
            }}
          >
            <option value="">{t('ticketCheck.anyDeparture')}</option>
            {(trips.data ?? []).map((trip) => (
              <option key={trip.id} value={trip.id}>
                {`${formatTime(trip.departure)} · ${nameOf(trip)}`}
              </option>
            ))}
          </Field>
        </div>
      )}
      <div className="grid items-start gap-6 md:grid-cols-2">
        <Panel title={t('ticketCheck.scan')}>
          <div className="p-5">
            <QrScanner
              onCode={(value) => {
                setCode(value);
                setCodeError('');
                checking.run(value);
              }}
            />
          </div>
        </Panel>
        <Panel title={t(texts.type)}>
          <form noValidate className="grid gap-4 p-5" onSubmit={submit}>
            <Field
              ref={input}
              label={t(texts.code)}
              hint={t(texts.hint)}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              value={code}
              error={codeError}
              onChange={(event: { target: { value: string } }) => {
                setCode(event.target.value);
                setCodeError('');
              }}
            />
            <button type="submit" className="button" disabled={checking.busy}>
              {t('ticketCheck.check')}
            </button>
          </form>
        </Panel>
      </div>
      <div aria-live="polite">
        {checking.busy && <p className="mt-6">{t('ticketCheck.checking')}</p>}
      </div>
      {checking.error && <div className="mt-6"><ErrorAlert error={checking.error} title={t('ticketCheck.checkFailed')} /></div>}
      {check && (
        <Result
          check={check}
          busy={boarding.busy}
          error={boarding.error}
          onBoard={() => boarding.run()}
          onNext={next}
        />
      )}
    </>
  );
}
