// The departures of one day. Managers can add one outside the schedules.
import { zodResolver } from '@hookform/resolvers/zod';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { useForm, type Resolver } from 'react-hook-form';
import { useNavigate, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import type { RequestError } from '../../api/error.ts';
import { api } from '../../api/index.js';
import { showFieldErrors } from '../../components/forms.ts';
import { ErrorAlert, Field } from '../../components/ui.jsx';
import { can, PERMISSIONS } from '../../constants/permissions.ts';
import { bookingUpdates } from '../../domain/liveUpdates.ts';
import { isValidDate, localDate } from '../../domain/time.ts';
import { useI18n } from '../../state/language.tsx';
import { useSession } from '../../state/session.tsx';
import type { FleetBus, OperatorRoute, StaffTrip } from '../../types/operations.ts';
import { emptyFares, tripSchema, type TripValues } from '../../validators/operations.ts';
import {
  Loaded, PageHeading, Panel, useStaffBase,
} from '../agency/shared.jsx';
import { ForCompany, useCompany } from './ForCompany.tsx';
import {
  FormButtons, FormFares, StaffTripRows, useIsAdmin, type Change,
} from './shared.tsx';

const FIELDS = [
  'routeId', 'busId', 'date', 'time', 'fares.standard', 'fares.premium', 'fares.vip',
] as const;

function TripForm({
  date, routes, buses, onClose,
}: { date: string; routes: OperatorRoute[]; buses: FleetBus[]; onClose: () => void }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const base = useStaffBase();
  const company = useCompany();
  const [failure, setFailure] = useState<RequestError | null>(null);
  const classesOf = (id: string) => buses.find((bus) => bus.id === id)?.classes ?? [];
  const {
    register, handleSubmit, setError, watch, formState: { errors, isSubmitting },
  } = useForm<TripValues>({
    resolver: zodResolver(tripSchema(classesOf)) as Resolver<TripValues>,
    defaultValues: {
      routeId: '', busId: '', date: date < localDate() ? localDate() : date, time: '', fares: emptyFares,
    },
  });
  const classes = classesOf(watch('busId'));

  async function submit(values: TripValues) {
    setFailure(null);
    const fares = { ...values.fares };
    for (const id of ['standard', 'premium', 'vip'] as const) if (!classes.includes(id)) fares[id] = '';
    try {
      const id = await api.addTrip({ ...values, fares }, company);
      toast.success(t('tripAdmin.added'));
      navigate(`${base}/trips/${id}`);
    } catch (error) {
      const failed = error as RequestError;
      if (!showFieldErrors<TripValues>(failed, [...FIELDS], setError)) setFailure(failed);
    }
  }
  const field = (name: Exclude<keyof TripValues, 'fares'>) =>
    ({ ...register(name), error: errors[name]?.message });

  return (
    <form noValidate onSubmit={handleSubmit(submit)} className="grid gap-4 p-5">
      {failure && <ErrorAlert error={failure} title={t('agency.changeFailed')} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field as="select" label={t('scheduleAdmin.route')} {...field('routeId')}>
          <option value="">{t('agency.choose')}</option>
          {routes.filter((route) => route.status === 'active').map((route) => (
            <option key={route.id} value={route.id}>{route.name}</option>
          ))}
        </Field>
        <Field as="select" label={t('agency.bus')} {...field('busId')}>
          <option value="">{t('agency.choose')}</option>
          {buses.filter((bus) => bus.status === 'active').map((bus) => (
            <option key={bus.id} value={bus.id}>{`${bus.name} · ${bus.plate}`}</option>
          ))}
        </Field>
        <Field label={t('trips.date')} type="date" min={localDate()} {...field('date')} />
        <Field label={t('trip.departure')} type="time" {...field('time')} />
        <FormFares classes={classes} register={register} errors={errors} />
      </div>
      <FormButtons busy={isSubmitting} onClose={onClose}>{t('tripAdmin.add')}</FormButtons>
    </form>
  );
}

function DayOfTrips({ company }: { company: string }) {
  const { t } = useI18n();
  const { user } = useSession();
  const isAdmin = useIsAdmin();
  const [params, setParams] = useSearchParams();
  const [adding, setAdding] = useState(false);
  const chosen = params.get('date');
  const date = isValidDate(chosen) ? chosen : localDate();
  // A trip belongs to one company, so administrators choose it first.
  const canAdd = can(user, PERMISSIONS.TRIPS_MANAGE) && (!isAdmin || Boolean(company));
  return (
    <>
      {adding && (
        <Panel title={t('tripAdmin.addTitle')} className="mb-6">
          <Loaded
            id={`trip-choices-${company}`}
            load={async () => {
              const [routes, buses] = await Promise.all([
                api.listRoutes(company), api.listFleet(company),
              ]);
              return { routes, buses };
            }}
          >
            {({ routes, buses }: { routes: OperatorRoute[]; buses: FleetBus[] }) => (
              <TripForm date={date} routes={routes} buses={buses} onClose={() => setAdding(false)} />
            )}
          </Loaded>
        </Panel>
      )}
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <Field
          className="w-full max-w-xs"
          type="date"
          label={t('trips.date')}
          value={date}
          onChange={(event: Change) => setParams((current) => {
            const next = new URLSearchParams(current);
            next.set('date', event.target.value);
            return next;
          }, { replace: true })}
        />
        {canAdd && !adding && (
          <button type="button" className="button" onClick={() => setAdding(true)}>
            <Plus size={18} aria-hidden="true" />
            {t('tripAdmin.add')}
          </button>
        )}
      </div>
      {isAdmin && !company && <p className="mb-5 text-ink-soft">{t('adminTransport.chooseToAdd')}</p>}
      {user?.role === 'agent' && <p className="mb-5 text-ink-soft">{t('tripAdmin.fromStation')}</p>}
      <Loaded
        key={date}
        id={`departures-${date}-${company}`}
        load={() => api.listDepartures(date, company)}
        live={bookingUpdates}
      >
        {(trips: StaffTrip[]) => (
          <Panel title={t('count.trips', { count: trips.length })}>
            <StaffTripRows trips={trips} empty={t('agency.noDepartures')} />
          </Panel>
        )}
      </Loaded>
    </>
  );
}

export function StaffDepartures() {
  const { t } = useI18n();
  return (
    <>
      <PageHeading title={t('agency.departures')} />
      <ForCompany withoutOne={t('admin.allAgencies')}>
        {(company) => <DayOfTrips company={company} />}
      </ForCompany>
    </>
  );
}
