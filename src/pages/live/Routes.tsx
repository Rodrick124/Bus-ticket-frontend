// The company's routes: where they start and end, and the stations on the way in order of travel.
import { zodResolver } from '@hookform/resolvers/zod';
import {
  ArrowDown, ArrowUp, Plus, X,
} from 'lucide-react';
import { useState } from 'react';
import { useFieldArray, useForm } from 'react-hook-form';
import { Link } from 'react-router';
import { toast } from 'sonner';
import type { ApiError, RequestError } from '../../api/error.ts';
import { api } from '../../api/index.js';
import { Tag } from '../../components/common/Tag.tsx';
import { ErrorAlert, Field } from '../../components/ui.jsx';
import { routeEndValue as endValue } from '../../domain/routes.ts';
import { formatDuration } from '../../domain/time.ts';
import { useAction } from '../../hooks.js';
import { useI18n } from '../../state/language.tsx';
import type { OperatorRoute, StationChoice } from '../../types/operations.ts';
import { routeSchema, type RouteValues } from '../../validators/operations.ts';
import { Loaded, PageHeading, Panel } from '../agency/shared.jsx';
import { ForCompany, useCompany, useCompanyPath } from './ForCompany.tsx';
import {
  FormButtons, formStyle, RemoveButton, rowStyle, smallButton, useIsAdmin,
} from './shared.tsx';

const emptyRoute: RouteValues = {
  name: '', origin: '', destination: '', distanceKm: '', durationMinutes: '', stops: [],
};
const emptyStop = {
  stationId: '', km: '', minutes: '', boarding: true, dropping: true,
};
const text = (value: number | null) => (value === null ? '' : String(value));

const toForm = (route: OperatorRoute): RouteValues => ({
  name: route.name,
  origin: endValue(route.origin),
  destination: endValue(route.destination),
  distanceKm: String(route.distanceKm),
  durationMinutes: String(route.durationMinutes),
  stops: route.stops.map((stop) => ({
    id: stop.id,
    stationId: stop.stationId,
    km: text(stop.km),
    minutes: text(stop.minutes),
    boarding: stop.boarding,
    dropping: stop.dropping,
  })),
});

function RouteForm({
  route, stations, onSaved, onClose,
}: {
  route: OperatorRoute | null;
  stations: StationChoice[];
  onSaved: (route: OperatorRoute) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const company = useCompany();
  const [failure, setFailure] = useState<RequestError | null>(null);
  const {
    register, control, handleSubmit, setError, formState: { errors, isSubmitting },
  } = useForm<RouteValues>({
    resolver: zodResolver(routeSchema), defaultValues: route ? toForm(route) : emptyRoute,
  });
  // `id` is the stop's own, so the library keeps its key under another name.
  const stops = useFieldArray({ control, name: 'stops', keyName: 'key' });

  async function submit(values: RouteValues) {
    setFailure(null);
    try {
      const saved = await api.saveRoute(values, route?.id, company);
      toast.success(t('agency.saved'));
      onSaved(saved);
    } catch (error) {
      const failed = error as RequestError;
      const fields = failed.code === 'VALIDATION' ? Object.entries((failed as ApiError).fields) : [];
      const known = fields.filter(([name]) => /^(name|origin|destination|distanceKm|durationMinutes|stops\.\d+\.(stationId|km|minutes))$/.test(name));
      known.forEach(([name, message], index) =>
        setError(name as keyof RouteValues, { message }, { shouldFocus: index === 0 }));
      if (!known.length || known.length < fields.length) setFailure(failed);
    }
  }

  const field = (name: Exclude<keyof RouteValues, 'stops'>) =>
    ({ ...register(name), error: errors[name]?.message });
  // Stations closed since, and cities without a station, stay choosable where they are used.
  const known = new Set(stations.map((station) => station.id));
  const options = [
    ...stations.map((station) => [station.id, `${station.city} – ${station.name}`]),
    ...(route ? [route.origin, route.destination, ...route.stops] : [])
      .filter((place) => !place.stationId || !known.has(place.stationId))
      .map((place) => [endValue(place), place.stationId ? `${place.city} – ${place.name}` : place.city]),
  ].map(([value, label]) => <option key={value} value={value}>{label}</option>);
  const stationSelect = (
    <>
      <option value="">{t('agency.choose')}</option>
      {options}
    </>
  );
  const label = route ? t('agency.editLabel', { name: route.name }) : t('routeAdmin.add');

  return (
    <form noValidate onSubmit={handleSubmit(submit)} className={formStyle} aria-label={label}>
      {failure && <ErrorAlert error={failure} title={t('agency.changeFailed')} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field as="select" label={t('routeAdmin.origin')} {...field('origin')}>{stationSelect}</Field>
        <Field as="select" label={t('routeAdmin.destination')} {...field('destination')}>{stationSelect}</Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label={t('routeAdmin.distance')} inputMode="numeric" autoComplete="off" {...field('distanceKm')} />
        <Field label={t('agency.duration')} inputMode="numeric" autoComplete="off" {...field('durationMinutes')} />
        <Field label={t('routeAdmin.name')} hint={t('routeAdmin.nameHint')} autoComplete="off" {...field('name')} />
      </div>
      <fieldset className="grid gap-3">
        <legend className="mb-1.5 font-medium">{t('routeAdmin.stops')}</legend>
        <p className="text-sm text-ink-soft">{t('routeAdmin.stopsHint')}</p>
        {stops.fields.length > 0 && (
          <ol className="grid gap-3">
            {stops.fields.map((stop, index) => {
              const problem = errors.stops?.[index];
              const number = index + 1;
              const iconButton = 'grid size-11 place-items-center rounded-xl hover:bg-canvas disabled:opacity-40';
              return (
                <li key={stop.key} className="rounded-xl border border-line bg-white p-4">
                  <fieldset className="grid gap-3">
                    <legend className="sr-only">{t('routeAdmin.stop', { number })}</legend>
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-semibold" aria-hidden="true">{t('routeAdmin.stop', { number })}</p>
                      <div className="flex">
                        <button
                          type="button"
                          className={iconButton}
                          aria-label={t('routeAdmin.moveUp', { number })}
                          disabled={index === 0}
                          onClick={() => stops.move(index, index - 1)}
                        >
                          <ArrowUp size={18} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className={iconButton}
                          aria-label={t('routeAdmin.moveDown', { number })}
                          disabled={index === stops.fields.length - 1}
                          onClick={() => stops.move(index, index + 1)}
                        >
                          <ArrowDown size={18} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className={iconButton}
                          aria-label={t('routeAdmin.removeStop', { number })}
                          onClick={() => stops.remove(index)}
                        >
                          <X size={18} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
                      <Field
                        as="select"
                        label={t('routeAdmin.station')}
                        error={problem?.stationId?.message}
                        {...register(`stops.${index}.stationId`)}
                      >
                        {stationSelect}
                      </Field>
                      <Field
                        label={t('routeAdmin.km')}
                        hint={t('apply.optional')}
                        inputMode="numeric"
                        autoComplete="off"
                        error={problem?.km?.message}
                        {...register(`stops.${index}.km`)}
                      />
                      <Field
                        label={t('routeAdmin.minutes')}
                        hint={t('apply.optional')}
                        inputMode="numeric"
                        autoComplete="off"
                        error={problem?.minutes?.message}
                        {...register(`stops.${index}.minutes`)}
                      />
                    </div>
                    <div className="flex flex-wrap gap-x-5">
                      <label className="flex min-h-11 items-center gap-2">
                        <input type="checkbox" className="size-5" {...register(`stops.${index}.boarding`)} />
                        {t('routeAdmin.boarding')}
                      </label>
                      <label className="flex min-h-11 items-center gap-2">
                        <input type="checkbox" className="size-5" {...register(`stops.${index}.dropping`)} />
                        {t('routeAdmin.dropping')}
                      </label>
                    </div>
                  </fieldset>
                </li>
              );
            })}
          </ol>
        )}
        {stops.fields.length < 20 && (
          <button
            type="button"
            className="button button-quiet justify-self-start"
            onClick={() => stops.append(emptyStop)}
          >
            <Plus size={18} aria-hidden="true" />
            {t('routeAdmin.addStop')}
          </button>
        )}
      </fieldset>
      <FormButtons busy={isSubmitting} onClose={onClose} />
    </form>
  );
}

function RouteRow({
  route, onEdit, onChange, onRemoved,
}: {
  route: OperatorRoute;
  onEdit: () => void;
  onChange: (route: OperatorRoute) => void;
  onRemoved: () => void;
}) {
  const { t } = useI18n();
  const { name } = route;
  const active = route.status === 'active';
  const switching = useAction(async () => {
    onChange(await api.setRouteStatus(route.id, active ? 'inactive' : 'active'));
    toast.success(t(active ? 'routeAdmin.paused' : 'routeAdmin.resumed'));
  });
  const places = [route.origin, ...route.stops, route.destination];
  return (
    <div className={rowStyle}>
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-2 font-semibold">
          <span className="break-words">{name}</span>
          {!active && <Tag tone="quiet">{t('routeAdmin.inactive')}</Tag>}
        </p>
        <p className="text-sm text-ink-soft">{places.map((place) => place.city).join(' → ')}</p>
        <p className="text-sm text-ink-soft">
          {t('routeAdmin.length', { km: route.distanceKm, time: formatDuration(route.durationMinutes) })}
          {route.stops.length > 0 && ` · ${t('routeAdmin.stopCount', { count: route.stops.length })}`}
        </p>
        {switching.error && <ErrorAlert error={switching.error} title={t('agency.changeFailed')} />}
      </div>
      <div className="flex flex-wrap gap-2">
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
          text={t('routeAdmin.removeText')}
          done={t('routeAdmin.removed')}
          onRemove={async () => {
            await api.archiveRoute(route.id);
            onRemoved();
          }}
        />
      </div>
    </div>
  );
}

interface RoutesData { routes: OperatorRoute[]; stations: StationChoice[] }

function RouteList({ data, setData }: { data: RoutesData; setData: (data: RoutesData) => void }) {
  const { t } = useI18n();
  const { routes, stations } = data;
  const stationsPath = useCompanyPath('stations');
  const [editing, setEditing] = useState('');
  const setRoutes = (next: OperatorRoute[]) => setData({ ...data, routes: next });
  const replace = (saved: OperatorRoute) =>
    setRoutes(routes.map((route) => (route.id === saved.id ? saved : route)));
  const canAdd = stations.length > 1;
  return (
    <Panel
      title={t('routeAdmin.count', { count: routes.length })}
      action={canAdd && (
        <button type="button" className="button" onClick={() => setEditing('new')}>
          <Plus size={18} aria-hidden="true" />
          {t('routeAdmin.add')}
        </button>
      )}
    >
      {!canAdd && (
        <p className="border-b border-line p-5">
          {t('routeAdmin.needsStations')}{' '}
          <Link className="link" to={stationsPath}>{t('stations.title')}</Link>
        </p>
      )}
      {editing === 'new' && (
        <RouteForm
          route={null}
          stations={stations}
          onSaved={(saved) => {
            setRoutes([...routes, saved]);
            setEditing('');
          }}
          onClose={() => setEditing('')}
        />
      )}
      {routes.length > 0 ? (
        <ul className="divide-y divide-line">
          {routes.map((route) => (
            <li key={route.id}>
              <RouteRow
                route={route}
                onEdit={() => setEditing(route.id)}
                onChange={replace}
                onRemoved={() => setRoutes(routes.filter((item) => item.id !== route.id))}
              />
              {editing === route.id && (
                <RouteForm
                  route={route}
                  stations={stations}
                  onSaved={(saved) => {
                    replace(saved);
                    setEditing('');
                  }}
                  onClose={() => setEditing('')}
                />
              )}
            </li>
          ))}
        </ul>
      ) : <p className="p-5 text-ink-soft">{t('routeAdmin.none')}</p>}
    </Panel>
  );
}

export function OperatorRoutes() {
  const { t } = useI18n();
  const isAdmin = useIsAdmin();
  return (
    <>
      <PageHeading title={t(isAdmin ? 'adminTransport.routes' : 'routeAdmin.title')} />
      {!isAdmin && <p className="mb-6 max-w-[65ch] text-ink-soft">{t('routeAdmin.intro')}</p>}
      <ForCompany>
        {(company) => (
          <Loaded
            id={`own-routes-${company}`}
            load={async () => {
              const [routes, stations] = await Promise.all([
                api.listRoutes(company), api.listRouteStations(company),
              ]);
              return { routes, stations };
            }}
          >
            {(data: RoutesData, { setData }) => <RouteList data={data} setData={setData} />}
          </Loaded>
        )}
      </ForCompany>
    </>
  );
}
