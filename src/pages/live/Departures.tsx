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
import { Loaded, PageHeading, Panel } from '../agency/shared.jsx';
import {
  FormButtons, FormFares, StaffTripRows, type Change,
} from './shared.tsx';

const FIELDS = [
  'routeId', 'busId', 'date', 'time', 'fares.standard', 'fares.premium', 'fares.vip',
] as const;

function TripForm({
  date, routes, buses, onClose,
}: { date: string; routes: OperatorRoute[]; buses: FleetBus[]; onClose: () => void }) {
  const { t } = useI18n();
  const navigate = useNavigate();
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
      const id = await api.addTrip({ ...values, fares });
      toast.success(t('tripAdmin.added'));
      navigate(`/operator/trips/${id}`);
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

export function StaffDepartures() {
  const { t } = useI18n();
  const { user } = useSession();
  const [params, setParams] = useSearchParams();
  const [adding, setAdding] = useState(false);
  const chosen = params.get('date');
  const date = isValidDate(chosen) ? chosen : localDate();
  return (
    <>
      <PageHeading title={t('agency.departures')}>
        {can(user, PERMISSIONS.TRIPS_MANAGE) && !adding && (
          <button type="button" className="button" onClick={() => setAdding(true)}>
            <Plus size={18} aria-hidden="true" />
            {t('tripAdmin.add')}
          </button>
        )}
      </PageHeading>
      {adding && (
        <Panel title={t('tripAdmin.addTitle')} className="mb-6">
          <Loaded
            id="trip-choices"
            load={async () => {
              const [routes, buses] = await Promise.all([api.listRoutes(), api.listFleet()]);
              return { routes, buses };
            }}
          >
            {({ routes, buses }: { routes: OperatorRoute[]; buses: FleetBus[] }) => (
              <TripForm date={date} routes={routes} buses={buses} onClose={() => setAdding(false)} />
            )}
          </Loaded>
        </Panel>
      )}
      <Field
        className="mb-5 max-w-xs"
        type="date"
        label={t('trips.date')}
        value={date}
        onChange={(event: Change) => setParams({ date: event.target.value }, { replace: true })}
      />
      {user?.role === 'agent' && <p className="mb-5 text-ink-soft">{t('tripAdmin.fromStation')}</p>}
      <Loaded
        key={date}
        id={`departures-${date}`}
        load={() => api.listDepartures(date)}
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
