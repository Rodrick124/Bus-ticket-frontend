// One departure: who travels, boarding them, and for managers every change to the trip itself.
import { Printer } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import { toast } from 'sonner';
import type { RequestError } from '../../api/error.ts';
import { api } from '../../api/index.js';
import { Tag } from '../../components/common/Tag.tsx';
import { ConfirmDialog } from '../../components/modals/ConfirmDialog.tsx';
import {
  Alert, ErrorAlert, Field, StatusTag,
} from '../../components/ui.jsx';
import { bookingUpdates } from '../../domain/liveUpdates.ts';
import { partForms, withClasses } from '../../domain/partFares.ts';
import { addHours, localDate } from '../../domain/time.ts';
import { useAction } from '../../hooks.js';
import { useI18n } from '../../state/language.tsx';
import type { TicketCheck } from '../../types/agent.ts';
import {
  SEAT_CLASSES, type FareForm, type FleetBus, type Manifest, type ManifestRow, type StaffTrip,
  type TripStatus,
} from '../../types/operations.ts';
import { fareErrors, partErrors } from '../../validators/operations.ts';
import {
  Loaded, PageHeading, Panel, Problem, useChange, useStaffBase,
} from '../agency/shared.jsx';
import { useCompanyName } from './CompanySelect.tsx';
import { PartFares } from './PartFares.tsx';
import {
  FareInputs, TripStatusTag, useBookingsPath, useIsAdmin, type Change,
} from './shared.tsx';

const beforeLeaving = (status: TripStatus) =>
  status === 'scheduled' || status === 'delayed' || status === 'boarding';

function Row({ row, trip, onBoarded }: {
  row: ManifestRow; trip: StaffTrip; onBoarded: () => void;
}) {
  const { t, formatMoney, formatDateTime } = useI18n();
  const bookings = useBookingsPath();
  const [refused, setRefused] = useState<TicketCheck | null>(null);
  const boarding = useAction(async () => {
    const check = await api.boardTicket(row.ticketNumber!, trip.id);
    setRefused(check.boardedNow ? null : check);
    if (check.boardedNow) onBoarded();
  });
  const waiting = row.passengers.filter((passenger) => !passenger.boarded).length;
  return (
    <li className="flex break-inside-avoid flex-wrap items-center justify-between gap-3 px-5 py-3">
      <div className="min-w-0">
        <ul>
          {row.passengers.map(({
            seat, name, idNumber, boarded,
          }) => (
            <li key={seat} className="font-semibold">
              {t('seat.list', { count: 1, list: seat })}{' · '}{name}
              {idNumber && <span className="font-normal text-ink-soft">{` · ${t('passengerId.short', { id: idNumber })}`}</span>}
              {boarded && <span className="font-normal text-success-deep">{` · ${t('agency.boarded')}`}</span>}
            </li>
          ))}
        </ul>
        <p className="text-sm text-ink-soft">
          <Link className="link reference" to={`${bookings}/${row.reference}`}>{row.reference}</Link>
          {' · '}{t('trip.route', { from: row.from, to: row.to })}
          {' · '}{row.phone}{' · '}{formatMoney(row.total)}
        </p>
        {boarding.error && <ErrorAlert error={boarding.error} title={t('ticketCheck.boardFailed')} />}
        {refused && (
          <Alert
            title={refused.result === 'too_early'
              ? t(refused.opensAt ? 'checkResult.too_early' : 'checkResult.too_early_undated', {
                date: refused.opensAt ? formatDateTime(refused.opensAt) : '',
              })
              : t(`checkResult.${refused.result}`)}
          />
        )}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <StatusTag status={row.status} />
        {row.ticketNumber && row.status === 'paid' && (waiting === 0
          ? <Tag tone="good">{t('agency.boarded')}</Tag>
          : trip.status !== 'cancelled' && trip.status !== 'completed' && (
            <button
              type="button"
              className="button button-quiet min-h-10 py-1.5 print:hidden"
              disabled={boarding.busy}
              aria-label={`${t('ticketCheck.board', { count: waiting })}, ${row.name}`}
              onClick={() => boarding.run()}
            >
              {t('ticketCheck.board', { count: waiting })}
            </button>
          ))}
      </div>
    </li>
  );
}

/** What can happen next to a trip. The backend has the same rules. */
const NEXT: Record<TripStatus, ('boarding' | 'departed' | 'in_transit' | 'completed')[]> = {
  scheduled: ['boarding', 'departed'],
  delayed: ['boarding', 'departed'],
  boarding: ['departed'],
  departed: ['in_transit', 'completed'],
  in_transit: ['completed'],
  completed: [],
  cancelled: [],
};
/** Boarding and leaving can be recorded from this many hours before departure. */
const EARLIEST_HOURS = 3;

function Progress({ trip, onDone }: { trip: StaffTrip; onDone: () => void }) {
  const { t, formatDateTime } = useI18n();
  const changing = useChange(
    (): Promise<null> => api.setTripStatus(trip.id, { status: next! }), onDone,
  );
  const [next, setNext] = useState<(typeof NEXT)[TripStatus][number] | null>(null);
  const opens = addHours(trip.expected, -EARLIEST_HOURS);
  const isEarly = beforeLeaving(trip.status) && opens > new Date().toISOString();
  return (
    <Panel title={t('tripAdmin.progress')}>
      <div className="grid gap-4 p-5">
        {isEarly && <p className="text-sm text-ink-soft">{t('tripAdmin.opensAt', { date: formatDateTime(opens) })}</p>}
        <div className="flex flex-wrap gap-3">
          {NEXT[trip.status].map((status) => (
            <button
              key={status}
              type="button"
              className="button button-quiet"
              disabled={isEarly || changing.busy}
              onClick={() => setNext(status)}
            >
              {t(`tripStep.${status}`)}
            </button>
          ))}
        </div>
        <ConfirmDialog
          open={next !== null}
          onClose={() => setNext(null)}
          title={next ? t(`tripStep.${next}`) : ''}
          confirmLabel={t('tripAdmin.confirmStep')}
          cancelLabel={t('agency.close')}
          busy={changing.busy}
          error={<Problem error={changing.error} />}
          onConfirm={() => changing.run()}
        >
          <p>{t('tripAdmin.stepText')}</p>
        </ConfirmDialog>
      </div>
    </Panel>
  );
}

function Delay({ trip, onDone }: { trip: StaffTrip; onDone: () => void }) {
  const { t } = useI18n();
  const [minutes, setMinutes] = useState(trip.delayMinutes ? String(trip.delayMinutes) : '');
  const [reason, setReason] = useState(trip.status === 'delayed' ? trip.reason ?? '' : '');
  const saving = useChange(() => api.setTripStatus(trip.id, {
    status: 'delayed', delayMinutes: Number(minutes), reason: reason.trim(),
  }), () => {
    toast.success(t('agency.saved'));
    onDone();
  });
  const errors = saving.errors as Record<string, string>;
  return (
    <Panel title={t('tripAdmin.delay')}>
      <form
        noValidate
        className="grid gap-4 p-5"
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          saving.run();
        }}
      >
        <Field
          label={t('tripAdmin.delayMinutes')}
          hint={t('tripAdmin.delayHint')}
          inputMode="numeric"
          autoComplete="off"
          value={minutes}
          error={errors.delayMinutes}
          onChange={(event: Change) => setMinutes(event.target.value)}
        />
        <Field
          label={t('agency.reason')}
          hint={t('tripAdmin.reasonHint')}
          maxLength={300}
          value={reason}
          error={errors.reason}
          onChange={(event: Change) => setReason(event.target.value)}
        />
        <Problem error={saving.error} />
        <button type="submit" className="button" disabled={saving.busy}>{t('tripAdmin.saveDelay')}</button>
      </form>
    </Panel>
  );
}

function BusAndPrices({ trip, manage, onDone }: {
  trip: StaffTrip; manage: NonNullable<Manifest['manage']>; onDone: () => void;
}) {
  const { t } = useI18n();
  const [busId, setBusId] = useState(manage.busId);
  const [fares, setFares] = useState(() => Object.fromEntries(
    SEAT_CLASSES.map((id) => [id, String(manage.fares[id] ?? '')]),
  ) as FareForm);
  const [parts, setParts] = useState(() => partForms(manage.parts));
  const [problems, setProblems] = useState<Record<string, string>>({});
  const classes = SEAT_CLASSES.filter((id) => manage.fares[id]);
  const saved = () => {
    toast.success(t('agency.saved'));
    onDone();
  };
  const moving = useChange(() => api.changeTripBus(trip.id, busId), saved);
  const pricing = useChange(() => api.saveTripFares(
    trip.id, fares, parts.map((part) => ({ ...part, fares: withClasses(part.fares, classes) })),
  ), saved);
  const selling = useChange(() => api.setTripSales(trip.id, !manage.onSale), saved);
  const priceErrors = pricing.errors as Record<string, string>;
  const busErrors = moving.errors as Record<string, string>;
  const busProblem = busErrors.busId
    || (Object.keys(busErrors).some((name) => name.startsWith('fares')) ? 'busFares' : '');
  return (
    <>
      {trip.status !== 'boarding' && (
        <Panel title={t('tripAdmin.changeBus')}>
          <Loaded id={`trip-buses-${manage.companyId}`} load={() => api.listFleet(manage.companyId)}>
            {(buses: FleetBus[]) => (
              <form
                noValidate
                className="grid gap-4 p-5"
                onSubmit={(event: FormEvent) => {
                  event.preventDefault();
                  moving.run();
                }}
              >
                <Field
                  as="select"
                  label={t('agency.bus')}
                  hint={t('tripAdmin.busHint')}
                  value={busId}
                  error={busProblem}
                  onChange={(event: Change) => setBusId(event.target.value)}
                >
                  {!buses.some((bus) => bus.id === manage.busId) && (
                    <option value={manage.busId}>{`${trip.busName} · ${trip.plate}`}</option>
                  )}
                  {buses.filter((bus) => bus.status === 'active' || bus.id === manage.busId).map((bus) => (
                    <option key={bus.id} value={bus.id}>{`${bus.name} · ${bus.plate}`}</option>
                  ))}
                </Field>
                <Problem error={moving.error} />
                <button type="submit" className="button" disabled={moving.busy || busId === manage.busId}>
                  {t('tripAdmin.changeBus')}
                </button>
              </form>
            )}
          </Loaded>
        </Panel>
      )}
      <Panel title={t('tripAdmin.sales')}>
        <form
          noValidate
          className="grid gap-4 p-5"
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            const found = {
              ...Object.fromEntries(Object.entries(fareErrors(fares, classes))
                .map(([id, code]) => [`fares.${id}`, code])),
              ...partErrors(parts, classes),
            };
            setProblems(found);
            if (!Object.keys(found).length) pricing.run();
          }}
        >
          <FareInputs
            classes={classes}
            field={(id) => ({
              value: fares[id],
              error: problems[`fares.${id}`] ?? priceErrors[`fares.${id}`],
              onChange: (event: Change) => setFares({ ...fares, [id]: event.target.value }),
            })}
          />
          <PartFares
            points={manage.points}
            classes={classes}
            value={parts}
            errorOf={(name) => problems[name] ?? priceErrors[name]}
            onChange={(next) => {
              setParts(next);
              setProblems({});
            }}
          />
          <p className="text-sm text-ink-soft">{t('tripAdmin.priceHint')}</p>
          <Problem error={pricing.error ?? selling.error} />
          <div className="flex flex-wrap gap-3">
            <button type="submit" className="button" disabled={pricing.busy}>{t('tripAdmin.savePrices')}</button>
            <button
              type="button"
              className="button button-quiet"
              disabled={selling.busy}
              onClick={() => selling.run()}
            >
              {t(manage.onSale ? 'tripAdmin.stopSales' : 'tripAdmin.startSales')}
            </button>
          </div>
        </form>
      </Panel>
    </>
  );
}

function CancelTrip({ trip, onDone }: { trip: StaffTrip; onDone: () => void }) {
  const { t } = useI18n();
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState('');
  const [open, setOpen] = useState(false);
  const cancelling = useChange(
    () => api.setTripStatus(trip.id, { status: 'cancelled', reason: reason.trim() }), onDone,
  );
  return (
    <Panel title={t('agency.cancelTrip')}>
      <form
        noValidate
        className="grid gap-4 p-5"
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          const isGiven = reason.trim().length >= 3;
          setProblem(isGiven ? '' : 'tripReason');
          setOpen(isGiven);
        }}
      >
        <p className="text-sm">{t('tripAdmin.cancelText')}</p>
        <Field
          label={t('agency.reason')}
          hint={t('tripAdmin.reasonHint')}
          maxLength={300}
          value={reason}
          error={problem}
          onChange={(event: Change) => setReason(event.target.value)}
        />
        <button type="submit" className="button button-quiet">{t('agency.cancelTrip')}</button>
      </form>
      <ConfirmDialog
        open={open}
        onClose={() => setOpen(false)}
        title={t('tripAdmin.cancelTitle')}
        confirmLabel={t('agency.yesCancel')}
        cancelLabel={t('common.keep')}
        busy={cancelling.busy}
        error={<Problem error={cancelling.error} />}
        onConfirm={() => cancelling.run()}
      >
        <p>{t('tripAdmin.cancelSeats', { count: trip.booked ?? 0 })}</p>
      </ConfirmDialog>
    </Panel>
  );
}

function PassengerList({ data, reload }: { data: Manifest; reload: () => void }) {
  const { t, formatDateTime } = useI18n();
  const base = useStaffBase();
  const isAdmin = useIsAdmin();
  const company = useCompanyName(isAdmin)(data.trip.companyId);
  const {
    trip, rows, manage, createdAt,
  } = data;
  const people = rows.flatMap((row) => row.passengers);
  const isOpen = beforeLeaving(trip.status);
  return (
    <>
      <p className="mb-1 flex flex-wrap items-center gap-3 text-lg">
        <span>{trip.name}{' · '}{formatDateTime(trip.departure)}</span>
        <TripStatusTag status={trip.status} />
      </p>
      <p className="mb-1">{[company, trip.busName, trip.plate].filter(Boolean).join(' · ')}</p>
      {trip.delayMinutes > 0 && trip.status !== 'cancelled' && (
        <p className="mb-3 font-semibold first-letter:uppercase">
          {t('tripAdmin.expectedAt', { date: formatDateTime(trip.expected) })}
          {trip.reason && ` · ${trip.reason}`}
        </p>
      )}
      {trip.status === 'cancelled' && (
        <p className="mb-3 rounded-xl bg-accent-pale p-4 font-semibold">
          {t('agency.tripCancelled')}{trip.reason && ` · ${trip.reason}`}
        </p>
      )}
      {manage && !manage.onSale && isOpen && (
        <p className="mb-3 rounded-xl bg-accent-pale p-4 font-semibold">{t('tripAdmin.salesStopped')}</p>
      )}
      <p className="mb-4 text-sm text-ink-soft">{t('agency.listCreated', { date: formatDateTime(createdAt) })}</p>
      <div className="mb-5 flex flex-wrap gap-3 print:hidden">
        <button type="button" className="button" onClick={() => window.print()}>
          <Printer size={18} aria-hidden="true" />
          {t('agency.print')}
        </button>
        {/* Administrators have no counter. */}
        {!isAdmin && (trip.status === 'scheduled' || trip.status === 'delayed') && (
          <Link
            className="button button-quiet"
            to={`${base}/new-booking?trip=${trip.id}&date=${localDate(trip.departure)}`}
          >
            {t('agency.newBooking')}
          </Link>
        )}
      </div>
      <Panel
        title={t('agency.seatsBooked', { count: people.length })}
        action={people.length > 0 && (
          <p className="text-sm text-ink-soft">
            {t('tripAdmin.boardedCount', { count: people.filter((person) => person.boarded).length })}
          </p>
        )}
      >
        {rows.length === 0
          ? <p className="p-5 text-ink-soft">{t('agency.noPassengers')}</p>
          : (
            <ul className="divide-y divide-line">
              {rows.map((row) => <Row key={row.reference} row={row} trip={trip} onBoarded={reload} />)}
            </ul>
          )}
      </Panel>
      {manage && NEXT[trip.status].length > 0 && (
        // A change starts these forms again with what was saved.
        <div key={`${trip.status}-${trip.delayMinutes}-${manage.busId}-${JSON.stringify([manage.fares, manage.parts])}`} className="mt-6 grid items-start gap-6 lg:grid-cols-2 print:hidden">
          <Progress trip={trip} onDone={reload} />
          {isOpen && <Delay trip={trip} onDone={reload} />}
          {isOpen && <BusAndPrices trip={trip} manage={manage} onDone={reload} />}
          {isOpen && <CancelTrip trip={trip} onDone={reload} />}
        </div>
      )}
    </>
  );
}

export function StaffTripPage() {
  const { t } = useI18n();
  const { tripId = '' } = useParams();
  return (
    <>
      <PageHeading title={t('agency.passengerList')} />
      <Loaded key={tripId} id={`manifest-${tripId}`} load={() => api.getManifest(tripId)} live={bookingUpdates}>
        {(data: Manifest, result) => (
          <PassengerList
            data={data}
            reload={() => {
              // The list stays on screen while the new one loads.
              api.getManifest(tripId).then(result.setData, (_error: RequestError) => result.reload());
            }}
          />
        )}
      </Loaded>
    </>
  );
}
