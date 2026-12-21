import { useState } from 'react';
import { useNavigate } from 'react-router';
import { api } from '../api/index.js';
import { config } from '../config.ts';
import { searchErrors, searchUrl } from '../domain/search.ts';
import { localDate } from '../domain/time.ts';
import { useLoad } from '../hooks.js';
import { useI18n } from '../state/language.tsx';
import { PlaceCombobox } from './PlaceCombobox.tsx';
import { Field } from './ui.jsx';

/**
 * `narrow` keeps two fields to a row, for use beside other content.
 * @param {{ initial: import('../types/domain.ts').Search, narrow?: boolean,
 *   onPassengersChange?: (passengers: number) => void, onSearch?: () => void }} props
 */
export function SearchForm({
  initial, narrow = false, onPassengersChange, onSearch,
}) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const places = useLoad('locations', api.listLocations);
  const stations = useLoad('stations', api.listStations);
  const [search, setSearch] = useState(initial);
  const [errors, setErrors] = useState({});

  function update(changes) {
    setSearch((current) => ({ ...current, ...changes }));
    setErrors({});
  }

  function setPassengers(passengers) {
    update({ passengers });
    onPassengersChange?.(passengers);
  }

  function handleSubmit(event) {
    event.preventDefault();
    const found = searchErrors(search);
    setErrors(found);
    const [firstError] = Object.keys(found);
    if (firstError) {
      event.currentTarget.elements.namedItem(firstError)?.focus();
      return;
    }
    navigate(searchUrl(search));
    onSearch?.();
  }

  if (places.error) {
    return (
      <div role="alert" className="card p-5">
        <p className="font-semibold">{t('search.citiesFailed')}</p>
        <button type="button" className="button mt-3" onClick={places.reload}>
          {t('common.tryAgain')}
        </button>
      </div>
    );
  }

  const cities = places.data?.locations ?? [];
  // Stations only help people find a city, so the form still works without them.
  const stationList = stations.data ?? [];
  const { passengers } = search;

  return (
    <form
      noValidate
      onSubmit={handleSubmit}
      aria-label={t('search.form')}
      className={`card grid items-start gap-4 p-5 sm:grid-cols-2 sm:p-6 ${narrow ? 'xl:grid-cols-1 xl:p-5' : 'lg:grid-cols-[1fr_1fr_1fr_auto_auto]'}`}
    >
      <PlaceCombobox
        label={t('trip.from')}
        name="from"
        value={search.from}
        places={cities}
        stations={stationList}
        error={errors.from}
        onChange={(from) => update({ from })}
      />
      <PlaceCombobox
        label={t('trip.to')}
        name="to"
        value={search.to}
        places={cities}
        stations={stationList}
        error={errors.to}
        onChange={(to) => update({ to })}
      />
      <Field
        type="date"
        label={t('search.date')}
        name="date"
        min={localDate()}
        value={search.date}
        error={errors.date}
        onChange={(event) => update({ date: event.target.value })}
      />
      <div role="group" aria-labelledby="passengers-label">
        <p id="passengers-label" className="mb-1.5 text-sm font-medium">
          {t('search.passengers')}
        </p>
        <div className="flex items-center gap-1">
          <button
            type="button"
            name="passengers"
            className="button button-quiet w-12 px-0"
            aria-label={t('search.removePassenger')}
            disabled={passengers <= config.minPassengers}
            onClick={() => setPassengers(passengers - 1)}
          >
            −
          </button>
          <output className="w-10 text-center text-lg font-semibold tabular-nums">{passengers}</output>
          <button
            type="button"
            className="button button-quiet w-12 px-0"
            aria-label={t('search.addPassenger')}
            disabled={passengers >= config.maxPassengers}
            onClick={() => setPassengers(passengers + 1)}
          >
            +
          </button>
        </div>
      </div>
      <button
        type="submit"
        className={`button button-accent sm:col-span-2 ${narrow ? 'xl:col-span-1' : 'lg:col-span-1 lg:mt-[1.65rem]'}`}
      >
        {t('search.submit')}
      </button>
    </form>
  );
}
