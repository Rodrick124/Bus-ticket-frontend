// Departures that repeat every week, or run on chosen dates. The backend makes the trips passengers can book from them.
import { zodResolver } from '@hookform/resolvers/zod';
import { Plus, X } from 'lucide-react';
import { useState, type KeyboardEvent } from 'react';
import {
  get, useForm, type Path, type Resolver,
} from 'react-hook-form';
import { Link } from 'react-router';
import { toast } from 'sonner';
import type { RequestError } from '../../api/error.ts';
import { api } from '../../api/index.js';
import { Tag } from '../../components/common/Tag.tsx';
import { showFieldErrors } from '../../components/forms.ts';
import { ErrorAlert, Field } from '../../components/ui.jsx';
import { partForms, routePoints, withClasses } from '../../domain/partFares.ts';
import {
  addDays, isValidDate, localDate, toUtc,
} from '../../domain/time.ts';
import { useAction } from '../../hooks.js';
import { useI18n } from '../../state/language.tsx';
import {
  SEAT_CLASSES, type FleetBus, type OperatorRoute, type OperatorSchedule, type TripsMade,
} from '../../types/operations.ts';
import {
  emptyFares, MOST_DATES, scheduleSchema, type ScheduleValues,
} from '../../validators/operations.ts';
import {
  Loaded, PageHeading, Panel, Problem, useChange,
} from '../agency/shared.jsx';
import { ForCompany, useCompany, useCompanyPath } from './ForCompany.tsx';
import { PartFares } from './PartFares.tsx';
import {
  FormButtons, FormFares, formStyle, RemoveButton, rowStyle, smallButton, useIsAdmin, type Change,
} from './shared.tsx';

/** From Monday. */
const WEEK = [1, 2, 3, 4, 5, 6, 0];
/** How far ahead a new schedule gets its trips at once. The backend adds the later ones itself. */
const FIRST_DAYS = 30;
/** The backend makes trips for at most this many days at a time. */
const MOST_DAYS = 92;

interface SchedulesData {
  schedules: OperatorSchedule[]; routes: OperatorRoute[]; buses: FleetBus[];
}

const FIELDS = [
  'routeId', 'busId', 'time', 'durationMinutes', 'days', 'dates', 'from', 'until',
  'fares.standard', 'fares.premium', 'fares.vip', 'opensDays', 'closesMinutes',
] as const;

/** Until when a schedule can get its trips now: its last day, unless that is too far ahead. */
function tripsUntil(schedule: OperatorSchedule) {
  const isWeekly = schedule.days.length > 0;
  const most = addDays(localDate(), isWeekly ? FIRST_DAYS : MOST_DAYS);
  return [most, schedule.until ?? ''].filter(Boolean).sort()[0]!;
}

function ChosenDates({ dates, error, onChange }: {
  dates: string[]; error?: string; onChange: (dates: string[]) => void;
}) {
  const { t, formatShortDay } = useI18n();
  const today = localDate();
  const [day, setDay] = useState('');
  const [problem, setProblem] = useState('');
  function add() {
    if (!isValidDate(day) || day < today) {
      setProblem('pastDate');
      return;
    }
    setProblem('');
    setDay('');
    onChange([...new Set([...dates, day])].sort());
  }
  return (
    <fieldset className="grid gap-3">
      <legend className="mb-1.5 font-medium">{t('scheduleDates.title')}</legend>
      <div className="flex flex-wrap items-end gap-3">
        <Field
          label={t('scheduleDates.day')}
          type="date"
          min={today}
          value={day}
          error={problem || error}
          onChange={(event: Change) => setDay(event.target.value)}
          onKeyDown={(event: KeyboardEvent) => {
            // Enter adds the day instead of sending the form without it.
            if (event.key !== 'Enter') return;
            event.preventDefault();
            add();
          }}
        />
        <button type="button" className="button button-quiet" disabled={dates.length >= MOST_DATES} onClick={add}>
          {t('scheduleDates.add')}
        </button>
      </div>
      <p role="status" className="text-sm text-ink-soft">{t('scheduleDates.count', { count: dates.length })}</p>
      {dates.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {dates.map((date) => {
            const text = formatShortDay(toUtc(date));
            return (
              <li key={date} className="flex items-center gap-1 rounded-full border border-line bg-white pl-3 text-sm">
                {text}
                <button
                  type="button"
                  className="grid size-9 place-items-center rounded-full hover:bg-canvas"
                  aria-label={t('scheduleDates.removeLabel', { date: text })}
                  onClick={() => onChange(dates.filter((item) => item !== date))}
                >
                  <X size={16} aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </fieldset>
  );
}

function ScheduleForm({
  schedule, data, onSaved, onClose,
}: {
  schedule: OperatorSchedule | null;
  data: SchedulesData;
  onSaved: (schedule: OperatorSchedule) => Promise<void> | void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const company = useCompany();
  const [failure, setFailure] = useState<RequestError | null>(null);
  const classesOf = (id: string) => data.buses.find((bus) => bus.id === id)?.classes ?? [];
  const {
    register, handleSubmit, setError, setValue, watch,
    formState: { errors, isSubmitting, isSubmitted },
  } = useForm<ScheduleValues>({
    resolver: zodResolver(scheduleSchema(classesOf)) as Resolver<ScheduleValues>,
    defaultValues: schedule ? {
      routeId: schedule.route.id,
      busId: schedule.bus.id,
      time: schedule.time,
      durationMinutes: schedule.durationMinutes === null ? '' : String(schedule.durationMinutes),
      runs: schedule.days.length > 0 ? 'weekly' : 'dates',
      days: schedule.days.length > 0 ? schedule.days : WEEK,
      dates: schedule.dates,
      from: schedule.from ?? localDate(),
      until: schedule.days.length > 0 ? schedule.until ?? '' : '',
      fares: Object.fromEntries(
        SEAT_CLASSES.map((id) => [id, String(schedule.fares[id] ?? '')]),
      ) as ScheduleValues['fares'],
      parts: partForms(schedule.parts),
      opensDays: String(schedule.opensDays),
      closesMinutes: String(schedule.closesMinutes),
    } : {
      routeId: '',
      busId: '',
      time: '',
      durationMinutes: '',
      runs: 'weekly',
      days: WEEK,
      dates: [],
      from: localDate(),
      until: '',
      fares: emptyFares,
      parts: [],
      opensDays: '30',
      closesMinutes: '30',
    },
  });
  const busId = watch('busId');
  const routeId = watch('routeId');
  const runs = watch('runs');
  const days = watch('days');
  const dates = watch('dates');
  const parts = watch('parts');
  const isWeekly = runs === 'weekly';
  const route = data.routes.find((item) => item.id === routeId);
  const classes = classesOf(busId);

  async function submit(values: ScheduleValues) {
    setFailure(null);
    // Prices left from another bus's classes don't count.
    const form = {
      ...values,
      fares: withClasses(values.fares, classes),
      parts: values.parts.map((part) => ({ ...part, fares: withClasses(part.fares, classes) })),
    };
    try {
      const saved = await api.saveSchedule(form, schedule?.id, company);
      toast.success(t('agency.saved'));
      await onSaved(saved);
    } catch (error) {
      const failed = error as RequestError;
      const names = [
        ...FIELDS, ...form.parts.map((_, index) => `parts.${index}.route` as Path<ScheduleValues>),
      ];
      if (!showFieldErrors<ScheduleValues>(failed, names, setError)) setFailure(failed);
    }
  }
  const field = (name: Exclude<keyof ScheduleValues, 'fares' | 'days' | 'dates' | 'parts' | 'runs'>) =>
    ({ ...register(name), error: errors[name]?.message });

  return (
    <form
      noValidate
      onSubmit={handleSubmit(submit)}
      className={formStyle}
      aria-label={schedule ? t('agency.editLabel', { name: schedule.name }) : t('agency.addSchedule')}
    >
      {failure && <ErrorAlert error={failure} title={t('agency.changeFailed')} />}
      <div className="grid gap-4 sm:grid-cols-2">
        {schedule
          ? <p><span className="mb-1.5 block font-medium">{t('scheduleAdmin.route')}</span>{schedule.route.name}</p>
          : (
            <Field
              as="select"
              label={t('scheduleAdmin.route')}
              {...register('routeId', { onChange: () => setValue('parts', []) })}
              error={errors.routeId?.message}
            >
              <option value="">{t('agency.choose')}</option>
              {data.routes.filter((route) => route.status === 'active').map((route) => (
                <option key={route.id} value={route.id}>{route.name}</option>
              ))}
            </Field>
          )}
        <Field as="select" label={t('agency.bus')} {...field('busId')}>
          <option value="">{t('agency.choose')}</option>
          {data.buses.filter((bus) => bus.status === 'active' || bus.id === schedule?.bus.id)
            .map((bus) => (
              <option key={bus.id} value={bus.id}>
                {`${bus.name} · ${bus.plate} · ${t(`tripClass.${bus.type}`)}`}
              </option>
            ))}
        </Field>
      </div>
      <fieldset>
        <legend className="mb-1.5 font-medium">{t('scheduleDates.runs')}</legend>
        <div className="flex flex-wrap gap-x-6">
          {(['weekly', 'dates'] as const).map((id) => (
            <label key={id} className="flex min-h-11 items-center gap-2">
              <input type="radio" className="size-5" value={id} {...register('runs')} />
              {t(`scheduleRuns.${id}`)}
            </label>
          ))}
        </div>
      </fieldset>
      {isWeekly ? (
        <fieldset>
          <legend className="mb-1.5 font-medium">{t('agency.days')}</legend>
          <div className="flex flex-wrap gap-x-5">
            {WEEK.map((day) => (
              <label key={day} className="flex min-h-11 items-center gap-2">
                <input
                  type="checkbox"
                  className="size-5"
                  checked={days.includes(day)}
                  onChange={(event) => setValue('days', event.target.checked
                    ? [...days, day] : days.filter((item) => item !== day), { shouldValidate: Boolean(errors.days) })}
                />
                {t(`weekday.${day}`)}
              </label>
            ))}
          </div>
          {errors.days && <p role="alert" className="mt-1.5 text-sm font-medium text-alert">{t('validation.days')}</p>}
        </fieldset>
      ) : (
        <ChosenDates
          dates={dates}
          error={(errors.dates as { message?: string } | undefined)?.message}
          onChange={(next) => setValue('dates', next, { shouldValidate: isSubmitted })}
        />
      )}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label={t('trip.departure')} type="time" {...field('time')} />
        <Field
          label={t('agency.duration')}
          hint={t('scheduleAdmin.durationHint')}
          inputMode="numeric"
          autoComplete="off"
          {...field('durationMinutes')}
        />
        {isWeekly && (
          <>
            <Field label={t('scheduleAdmin.from')} type="date" {...field('from')} />
            <Field label={t('scheduleAdmin.until')} hint={t('apply.optional')} type="date" {...field('until')} />
          </>
        )}
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        {classes.length > 0
          ? <FormFares classes={classes} register={register} errors={errors} />
          : <p className="text-sm text-ink-soft sm:col-span-3">{t('scheduleAdmin.chooseBus')}</p>}
      </div>
      {route && (
        <PartFares
          points={routePoints(route)}
          classes={classes}
          value={parts}
          errorOf={(name) => (get(errors, name) as { message?: string } | undefined)?.message}
          onChange={(next) => setValue('parts', next, { shouldValidate: isSubmitted })}
        />
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('scheduleAdmin.opens')} inputMode="numeric" autoComplete="off" {...field('opensDays')} />
        <Field label={t('scheduleAdmin.closes')} inputMode="numeric" autoComplete="off" {...field('closesMinutes')} />
      </div>
      {schedule && <p className="text-sm text-ink-soft">{t('scheduleAdmin.laterTrips')}</p>}
      <FormButtons busy={isSubmitting} onClose={onClose} />
    </form>
  );
}

/** What came of making trips. Days the bus was busy have no trip, so the operator must hear it. */
function Made({ made }: { made: TripsMade }) {
  const { t, formatShortDay, formatList } = useI18n();
  return (
    <div role="status" className="border-t border-line bg-brand-pale px-5 py-4">
      <p className="font-semibold">{t('scheduleAdmin.made', { count: made.created })}</p>
      {made.conflicts.length > 0 && (
        <p className="mt-1">
          {t('scheduleAdmin.conflicts', {
            count: made.conflicts.length,
            dates: formatList(made.conflicts.map((item) => formatShortDay(toUtc(item.serviceDate)))),
          })}
        </p>
      )}
    </div>
  );
}

function MakeTrips({ schedule, onMade, onClose }: {
  schedule: OperatorSchedule; onMade: (made: TripsMade, until: string) => void; onClose: () => void;
}) {
  const { t } = useI18n();
  const today = localDate();
  const [until, setUntil] = useState(addDays(today, FIRST_DAYS));
  const making = useChange(
    () => api.makeTrips(schedule.id, until), (made: TripsMade) => onMade(made, until),
  );
  const errors = making.errors as Record<string, string>;
  return (
    <form
      noValidate
      className={formStyle}
      aria-label={t('scheduleAdmin.makeLabel', { name: schedule.name })}
      onSubmit={(event) => {
        event.preventDefault();
        making.run();
      }}
    >
      <Field
        className="max-w-xs"
        label={t('scheduleAdmin.makeUntil')}
        type="date"
        min={today}
        max={addDays(today, MOST_DAYS)}
        value={until}
        error={errors.until}
        onChange={(event: Change) => setUntil(event.target.value)}
      />
      <Problem error={making.error} />
      <FormButtons busy={making.busy} onClose={onClose}>{t('scheduleAdmin.make')}</FormButtons>
    </form>
  );
}

function ScheduleRow({
  schedule, onEdit, onMake, onChange, onRemoved,
}: {
  schedule: OperatorSchedule;
  onEdit: () => void;
  onMake: () => void;
  onChange: (schedule: OperatorSchedule) => void;
  onRemoved: () => void;
}) {
  const { t, formatShortDay, formatMoney } = useI18n();
  const active = schedule.status === 'active';
  const name = `${schedule.route.name}, ${schedule.time}`;
  const switching = useAction(async () => {
    onChange(await api.setScheduleStatus(schedule.id, active ? 'inactive' : 'active'));
    toast.success(t(active ? 'scheduleAdmin.paused' : 'scheduleAdmin.resumed'));
  });
  const day = (date: string) => formatShortDay(toUtc(date));
  // The next ones say more than the number alone.
  const coming = schedule.dates.filter((date) => date >= localDate()).slice(0, 4).map(day);
  let runs = [t('scheduleAdmin.chosenDates', { count: schedule.dates.length }), coming.join(', ')]
    .filter(Boolean).join(': ');
  if (schedule.days.length === 7) runs = t('agency.everyDay');
  else if (schedule.days.length) {
    runs = WEEK.filter((item) => schedule.days.includes(item)).map((item) => t(`weekday.${item}`)).join(', ');
  }
  return (
    <div className={rowStyle}>
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-2 font-semibold">
          <span className="tabular-nums">{schedule.time}</span>
          <span className="break-words">{schedule.route.name}</span>
          {!active && <Tag tone="quiet">{t('scheduleAdmin.inactive')}</Tag>}
        </p>
        <p className="text-sm text-ink-soft">
          {runs}{' · '}{schedule.bus.name} ({schedule.bus.plate})
        </p>
        <p className="text-sm text-ink-soft">
          {SEAT_CLASSES.filter((id) => schedule.fares[id])
            .map((id) => `${t(`seatClass.${id}`)} ${formatMoney(schedule.fares[id]!)}`).join(' · ')}
          {schedule.parts.length > 0 && ` · ${t('partFares.count', { count: schedule.parts.length })}`}
        </p>
        <p className="text-sm text-ink-soft">
          {schedule.until && `${t('scheduleAdmin.endsOn', { date: day(schedule.until) })} · `}
          {schedule.tripsUntil
            ? t('scheduleAdmin.tripsUntil', { date: day(schedule.tripsUntil) })
            : t('scheduleAdmin.noTrips')}
        </p>
        {switching.error && <ErrorAlert error={switching.error} title={t('agency.changeFailed')} />}
      </div>
      <div className="flex flex-wrap gap-2 md:max-w-xs md:justify-end">
        {active && (
          <button
            type="button"
            className={`${smallButton} button-quiet`}
            aria-label={t('scheduleAdmin.makeLabel', { name })}
            onClick={onMake}
          >
            {t('scheduleAdmin.make')}
          </button>
        )}
        <button
          type="button"
          className={`${smallButton} button-quiet`}
          aria-label={t('agency.editLabel', { name })}
          onClick={onEdit}
        >
          {t('agency.edit')}
        </button>
        <button
          type="button"
          className={`${smallButton} button-quiet`}
          disabled={switching.busy}
          aria-label={t(active ? 'scheduleAdmin.pauseLabel' : 'scheduleAdmin.resumeLabel', { name })}
          onClick={() => switching.run()}
        >
          {t(active ? 'scheduleAdmin.pause' : 'scheduleAdmin.resume')}
        </button>
        <RemoveButton
          name={name}
          text={t('scheduleAdmin.removeText')}
          done={t('scheduleAdmin.removed')}
          onRemove={async () => {
            await api.archiveSchedule(schedule.id);
            onRemoved();
          }}
        />
      </div>
    </div>
  );
}

type Open = { id: string; task: 'edit' | 'make' };

function ScheduleList({ data, setData }: {
  data: SchedulesData; setData: (data: SchedulesData) => void;
}) {
  const { t } = useI18n();
  const { schedules, routes, buses } = data;
  const isAdmin = useIsAdmin();
  const routesPath = useCompanyPath('routes');
  const busesPath = useCompanyPath('fleet');
  const [open, setOpen] = useState<Open | null>(null);
  const [made, setMade] = useState<{ id: string; made: TripsMade } | null>(null);
  const [notMade, setNotMade] = useState<RequestError | null>(null);
  const setSchedules = (next: OperatorSchedule[]) => setData({ ...data, schedules: next });
  const replace = (saved: OperatorSchedule) =>
    setSchedules(schedules.map((item) => (item.id === saved.id ? saved : item)));
  const canAdd = routes.some((route) => route.status === 'active')
    && buses.some((bus) => bus.status === 'active');

  /** The schedule is saved either way, so a problem with its trips is said apart. */
  async function withTrips(saved: OperatorSchedule) {
    let shown = saved;
    setNotMade(null);
    try {
      const until = tripsUntil(saved);
      const result = await api.makeTrips(saved.id, until);
      setMade({ id: saved.id, made: result });
      shown = { ...saved, tripsUntil: [saved.tripsUntil ?? '', until].sort().at(-1)! };
    } catch (error) {
      setNotMade(error as RequestError);
    }
    return shown;
  }

  async function added(saved: OperatorSchedule) {
    const shown = await withTrips(saved);
    setSchedules([...schedules, shown]);
    setOpen(null);
  }

  /**
   * The backend adds trips after the last day that has them, so a date chosen before that day would
   * never get one by itself.
   */
  async function changed(saved: OperatorSchedule) {
    const isDated = saved.dates.length > 0 && saved.status === 'active' && (saved.until ?? '') >= localDate();
    replace(isDated ? await withTrips(saved) : saved);
    setOpen(null);
  }

  return (
    <Panel
      title={t('agency.scheduleCount', { count: schedules.length })}
      action={canAdd && (
        <button type="button" className="button" onClick={() => setOpen({ id: 'new', task: 'edit' })}>
          <Plus size={18} aria-hidden="true" />
          {t('agency.addSchedule')}
        </button>
      )}
    >
      {!canAdd && (
        <p className="border-b border-line p-5">
          {t('scheduleAdmin.needs')}{' '}
          <Link className="link" to={routesPath}>{t(isAdmin ? 'adminTransport.routes' : 'routeAdmin.title')}</Link>{' · '}
          <Link className="link" to={busesPath}>{t('agency.buses')}</Link>
        </p>
      )}
      {notMade && (
        <div className="border-b border-line p-5">
          <p className="mb-2 font-semibold">{t('scheduleAdmin.notMade')}</p>
          <ErrorAlert error={notMade} title={t('scheduleAdmin.notMade')} />
        </div>
      )}
      {open?.id === 'new' && (
        <ScheduleForm schedule={null} data={data} onSaved={added} onClose={() => setOpen(null)} />
      )}
      {schedules.length > 0 ? (
        <ul className="divide-y divide-line">
          {schedules.map((schedule) => (
            <li key={schedule.id}>
              <ScheduleRow
                schedule={schedule}
                onEdit={() => setOpen({ id: schedule.id, task: 'edit' })}
                onMake={() => setOpen({ id: schedule.id, task: 'make' })}
                onChange={replace}
                onRemoved={() => setSchedules(schedules.filter((item) => item.id !== schedule.id))}
              />
              {made?.id === schedule.id && <Made made={made.made} />}
              {open?.id === schedule.id && open.task === 'edit' && (
                <ScheduleForm
                  schedule={schedule}
                  data={data}
                  onSaved={changed}
                  onClose={() => setOpen(null)}
                />
              )}
              {open?.id === schedule.id && open.task === 'make' && (
                <MakeTrips
                  schedule={schedule}
                  onMade={(result, until) => {
                    setMade({ id: schedule.id, made: result });
                    replace({
                      ...schedule,
                      tripsUntil: [schedule.tripsUntil ?? '', until].sort().at(-1)!,
                    });
                    setOpen(null);
                  }}
                  onClose={() => setOpen(null)}
                />
              )}
            </li>
          ))}
        </ul>
      ) : <p className="p-5 text-ink-soft">{t('agency.noSchedules')}</p>}
    </Panel>
  );
}

export function OperatorSchedules() {
  const { t } = useI18n();
  return (
    <>
      <PageHeading title={t('agency.schedules')} />
      <p className="mb-6 max-w-[65ch] text-ink-soft">{t('scheduleAdmin.intro')}</p>
      <ForCompany>
        {(company) => (
          <Loaded
            id={`own-schedules-${company}`}
            load={async () => {
              const [schedules, routes, buses] = await Promise.all([
                api.listSchedules(company), api.listRoutes(company), api.listFleet(company),
              ]);
              return { schedules, routes, buses };
            }}
          >
            {(data: SchedulesData, { setData }) => <ScheduleList data={data} setData={setData} />}
          </Loaded>
        )}
      </ForCompany>
    </>
  );
}
