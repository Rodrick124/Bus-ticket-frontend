import { useState } from 'react';
import { useNavigate } from 'react-router';
import { api } from '../api/index.js';
import { config } from '../config.js';
import { searchErrors, searchUrl } from '../domain/search.js';
import { localDate } from '../domain/time.js';
import { useLoad } from '../hooks.js';
import { useI18n } from '../state/language.jsx';
import { Field } from './ui.jsx';

export function SearchForm({ initial, onPassengersChange, onSearch }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const places = useLoad('locations', api.listLocations);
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

  const options = (places.data?.locations ?? []).map((place) => (
    <option key={place.id} value={place.id}>{place.name}</option>
  ));
  const { passengers } = search;

  return (
    <form
      noValidate
      onSubmit={handleSubmit}
      aria-label={t('search.form')}
      className="card grid items-start gap-4 p-5 sm:grid-cols-2 sm:p-6 lg:grid-cols-[1fr_1fr_1fr_auto_auto]"
    >
      <Field
        as="select"
        label={t('trip.from')}
        name="from"
        value={search.from}
        error={errors.from}
        onChange={(event) => update({ from: event.target.value })}
      >
        <option value="">{t('search.chooseCity')}</option>
        {options}
      </Field>
      <Field
        as="select"
        label={t('trip.to')}
        name="to"
        value={search.to}
        error={errors.to}
        onChange={(event) => update({ to: event.target.value })}
      >
        <option value="">{t('search.chooseCity')}</option>
        {options}
      </Field>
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
      <button type="submit" className="button button-accent sm:col-span-2 lg:col-span-1 lg:mt-[1.65rem]">
        {t('search.submit')}
      </button>
    </form>
  );
}
