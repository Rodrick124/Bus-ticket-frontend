import { useState } from 'react';
import { api } from '../../api/index.js';
import { Field, Pagination } from '../../components/ui.jsx';
import { formatDuration } from '../../domain/time.js';
import { useI18n } from '../../state/language.jsx';
import {
  CrewFields, Loaded, PageHeading, Panel, Problem, Select, useChange,
} from './shared.jsx';

const PAGE_SIZE = 10;
const week = [1, 2, 3, 4, 5, 6, 0];

const emptySchedule = {
  from: '', to: '', time: '', days: week, durationMinutes: '', price: '', busId: '', driverIds: [],
};

function AddSchedule({ fleet, onSaved, onClose }) {
  const { t } = useI18n();
  const [form, setForm] = useState(emptySchedule);
  const adding = useChange(() => api.addSchedule(form), () => {
    onSaved();
    onClose();
  });
  const bind = (name) => ({
    name,
    value: form[name],
    error: adding.errors[name],
    onChange: (event) => setForm({ ...form, [name]: event.target.value }),
  });
  const cities = fleet.locations.map(({ id, name }) => [id, name]);
  return (
    <Panel title={t('agency.addSchedule')} className="mb-5">
      <form
        noValidate
        className="grid gap-4 p-5 sm:grid-cols-2"
        onSubmit={(event) => {
          event.preventDefault();
          adding.run();
        }}
      >
        <Select label={t('trip.from')} options={cities} {...bind('from')} />
        <Select label={t('trip.to')} options={cities} {...bind('to')} />
        <Field label={t('trip.departure')} type="time" {...bind('time')} />
        <Field label={t('agency.duration')} type="number" min="1" {...bind('durationMinutes')} />
        <Field label={t('agency.price')} type="number" min="1" {...bind('price')} />
        <Select
          label={t('agency.bus')}
          options={fleet.buses.filter((bus) => bus.active)
            .map((bus) => [bus.id, `${bus.plate} · ${t(`tripClass.${bus.travelClass}`)}`])}
          {...bind('busId')}
        />
        <CrewFields
          drivers={fleet.drivers}
          value={form.driverIds}
          error={adding.errors.driverIds}
          onChange={(driverIds) => setForm({ ...form, driverIds })}
        />
        <fieldset className="sm:col-span-2">
          <legend className="mb-1.5 text-sm font-medium">{t('agency.days')}</legend>
          <div className="flex flex-wrap gap-x-5">
            {week.map((day) => (
              <label key={day} className="flex min-h-11 items-center gap-2">
                <input
                  type="checkbox"
                  className="size-5"
                  checked={form.days.includes(day)}
                  onChange={(event) => setForm({
                    ...form,
                    days: event.target.checked
                      ? [...form.days, day]
                      : form.days.filter((item) => item !== day),
                  })}
                />
                {t(`weekday.${day}`)}
              </label>
            ))}
          </div>
          {adding.errors.days && <p className="text-sm font-medium text-alert">{t('validation.days')}</p>}
        </fieldset>
        <p className="text-sm text-ink-soft sm:col-span-2">{t('agency.startsTomorrow')}</p>
        <div className="sm:col-span-2"><Problem error={adding.error} /></div>
        <div className="flex flex-wrap gap-3 sm:col-span-2">
          <button type="submit" className="button" disabled={adding.busy}>
            {t('agency.addSchedule')}
          </button>
          <button type="button" className="button button-quiet" onClick={onClose}>
            {t('agency.close')}
          </button>
        </div>
      </form>
    </Panel>
  );
}

function Schedule({ schedule, fleet, onSaved }) {
  const { t, formatMoney, formatShortDay } = useI18n();
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [price, setPrice] = useState(String(schedule.price));
  const [driverIds, setDriverIds] = useState(schedule.driverIds);
  const saving = useChange(() => api.updateSchedule(schedule.id, { price, driverIds }), () => {
    setEditing(false);
    onSaved();
  });
  const stopping = useChange(() => api.stopSchedule(schedule.id), onSaved);
  const nameOf = (id) => fleet.locations.find((place) => place.id === id).name;
  const route = t('trip.route', { from: nameOf(schedule.from), to: nameOf(schedule.to) });
  const label = `${route}, ${schedule.time}`;
  const days = schedule.days.length === week.length
    ? t('agency.everyDay')
    : week.filter((day) => schedule.days.includes(day)).map((day) => t(`weekday.${day}`)).join(', ');
  const crew = fleet.drivers.filter((driver) => schedule.driverIds.includes(driver.id));
  return (
    <li className="px-5 py-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold">{schedule.time}{' · '}{route}</p>
          <p className="text-sm text-ink-soft">
            {days}{' · '}{formatDuration(schedule.durationMinutes)}{' · '}{formatMoney(schedule.price)}
            {' · '}{fleet.buses.find((bus) => bus.id === schedule.busId).plate}
            {' · '}{crew.map((driver) => driver.name).join(', ')}
          </p>
          {schedule.until && (
            <p className="text-sm font-semibold">
              {t('agency.stopsFrom', { date: formatShortDay(`${schedule.until}T12:00:00Z`) })}
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="button button-quiet"
            aria-expanded={editing}
            aria-label={t('agency.editLabel', { name: label })}
            onClick={() => setEditing(!editing)}
          >
            {t('agency.edit')}
          </button>
          {!schedule.until && (
            <button
              type="button"
              className="button button-quiet"
              disabled={stopping.busy}
              aria-label={confirming ? undefined : t('agency.stopLabel', { name: label })}
              onClick={() => {
                if (confirming) stopping.run();
                setConfirming(!confirming);
              }}
            >
              {confirming ? t('agency.yesStop') : t('agency.stop')}
            </button>
          )}
        </div>
      </div>
      {confirming && <p role="status" className="mt-2 text-sm font-semibold">{t('agency.confirmStop')}</p>}
      <Problem error={stopping.error} />
      {editing && (
        <form
          noValidate
          className="mt-4 grid gap-4 sm:grid-cols-3"
          onSubmit={(event) => {
            event.preventDefault();
            saving.run();
          }}
        >
          <Field
            label={t('agency.price')}
            type="number"
            min="1"
            value={price}
            error={saving.errors.price}
            onChange={(event) => setPrice(event.target.value)}
          />
          <CrewFields
            drivers={fleet.drivers}
            value={driverIds}
            error={saving.errors.driverIds}
            onChange={setDriverIds}
          />
          <p className="text-sm text-ink-soft sm:col-span-3">{t('agency.otherChanges')}</p>
          <div className="sm:col-span-3"><Problem error={saving.error} /></div>
          <button type="submit" className="button justify-self-start" disabled={saving.busy}>
            {t('agency.save')}
          </button>
        </form>
      )}
    </li>
  );
}

function List({ fleet, onSaved }) {
  const { t } = useI18n();
  const [city, setCity] = useState('');
  const [page, setPage] = useState(1);
  const [adding, setAdding] = useState(false);
  const found = fleet.schedules
    .filter((item) => !city || item.from === city)
    .sort((a, b) => a.from.localeCompare(b.from) || a.time.localeCompare(b.time));
  const pageCount = Math.ceil(found.length / PAGE_SIZE);
  const current = Math.max(1, Math.min(page, pageCount));
  return (
    <>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <Select
          className="w-full sm:w-64"
          label={t('home.leavingFrom')}
          empty={t('agency.allCities')}
          options={fleet.locations.map(({ id, name }) => [id, name])}
          value={city}
          onChange={(event) => {
            setCity(event.target.value);
            setPage(1);
          }}
        />
        {!adding && (
          <button type="button" className="button" onClick={() => setAdding(true)}>
            {t('agency.addSchedule')}
          </button>
        )}
      </div>
      {adding && <AddSchedule fleet={fleet} onSaved={onSaved} onClose={() => setAdding(false)} />}
      <Panel title={t('agency.scheduleCount', { count: found.length })}>
        {found.length === 0 && <p className="p-5 text-ink-soft">{t('agency.noSchedules')}</p>}
        <ul className="divide-y divide-line">
          {found.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE).map((schedule) => (
            <Schedule key={schedule.id} schedule={schedule} fleet={fleet} onSaved={onSaved} />
          ))}
        </ul>
      </Panel>
      {pageCount > 1 && <Pagination page={current} pageCount={pageCount} onChange={setPage} />}
    </>
  );
}

export function Schedules() {
  const { t } = useI18n();
  return (
    <>
      <PageHeading title={t('agency.schedules')} />
      <Loaded id="agency-schedules" load={api.getFleet}>
        {(fleet, result) => (
          <List fleet={fleet} onSaved={async () => result.setData(await api.getFleet())} />
        )}
      </Loaded>
    </>
  );
}
