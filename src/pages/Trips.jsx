import { ArrowRight, ChevronLeft, ChevronRight, Pencil, SlidersHorizontal, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { api } from '../api/index.js';
import { SearchForm } from '../components/SearchForm.jsx';
import { TripCard } from '../components/TripCard.jsx';
import { TripFilters } from '../components/TripFilters.jsx';
import { LoadError, Loading } from '../components/ui.jsx';
import {
  filterTrips, readPassengers, readSearch, searchErrors, searchUrl,
} from '../domain/search.js';
import { addDays, localDate, toUtc } from '../domain/time.js';
import { useLoad, useMediaQuery, useTitle } from '../hooks.js';
import { useI18n } from '../state/language.jsx';

const PAGE_SIZE = 5;

const readFilters = (params) => ({
  dayPart: params.getAll('dayPart'),
  travelClass: params.getAll('travelClass'),
  agency: params.getAll('agency'),
  maxPrice: params.get('maxPrice') ?? '',
  sort: params.get('sort') ?? '',
});

function withFilters(search, filters) {
  const params = new URLSearchParams(searchUrl(search).split('?')[1]);
  for (const [name, values] of Object.entries(filters)) {
    for (const value of [values].flat()) if (value) params.append(name, value);
  }
  return params;
}

function Pagination({ page, pageCount, onChange }) {
  const { t } = useI18n();
  const arrow = 'grid size-10 place-items-center rounded-full text-brand-deep hover:bg-brand-pale disabled:text-control disabled:hover:bg-transparent';
  return (
    <nav aria-label={t('trips.pages')} className="mt-6 flex flex-wrap justify-center gap-1">
      <button
        type="button"
        className={arrow}
        aria-label={t('trips.previousPage')}
        disabled={page === 1}
        onClick={() => onChange(page - 1)}
      >
        <ChevronLeft size={18} aria-hidden="true" />
      </button>
      {Array.from({ length: pageCount }, (_, index) => index + 1).map((number) => (
        <button
          key={number}
          type="button"
          className={`size-10 rounded-full font-semibold tabular-nums ${number === page ? 'bg-ink text-white' : 'hover:bg-brand-pale'}`}
          aria-label={t('trips.page', { number })}
          aria-current={number === page ? 'page' : undefined}
          onClick={() => onChange(number)}
        >
          {number}
        </button>
      ))}
      <button
        type="button"
        className={arrow}
        aria-label={t('trips.nextPage')}
        disabled={page === pageCount}
        onClick={() => onChange(page + 1)}
      >
        <ChevronRight size={18} aria-hidden="true" />
      </button>
    </nav>
  );
}

function Results({ search }) {
  const { t } = useI18n();
  const [params, setParams] = useSearchParams();
  const isWide = useMediaQuery('(min-width: 64rem)');
  const trips = useLoad(searchUrl(search), () => api.searchTrips(search));
  const [filters, setFilters] = useState(() => readFilters(params));
  const listRef = useRef(null);

  // State responds at once. The address is a copy that survives a reload or going back.
  function updateFilters(changes) {
    const next = { ...filters, ...changes };
    setFilters(next);
    setParams(withFilters(search, next), { replace: true });
  }

  // Changing a filter or the sort order rebuilds the address without a page, so it starts at 1.
  function changePage(number) {
    const next = withFilters(search, filters);
    if (number > 1) next.set('page', number);
    setParams(next, { replace: true });
    listRef.current.focus({ preventScroll: true });
    listRef.current.scrollIntoView();
  }

  const resetFilters = () =>
    updateFilters({ dayPart: [], travelClass: [], agency: [], maxPrice: '' });

  if (trips.loading) return <Loading>{t('trips.loading')}</Loading>;
  if (trips.error) {
    return (
      <LoadError error={trips.error} onRetry={trips.reload} title={t('trips.failed')} />
    );
  }
  if (!trips.data.length) {
    return (
      <div className="card p-6 sm:p-10">
        <h2 className="text-xl">{t('trips.noneTitle')}</h2>
        <p className="mt-2 max-w-[60ch] text-ink-soft">
          {t('trips.noneText')}
        </p>
        <Link
          className="button mt-6"
          to={searchUrl({ ...search, date: addDays(search.date, 1) })}
        >
          {t('trips.seeNextDay')}
        </Link>
      </div>
    );
  }

  const shown = filterTrips(trips.data, filters);
  const pageCount = Math.ceil(shown.length / PAGE_SIZE);
  // The address can be edited by hand, so keep the page within range.
  const page = Math.max(1, Math.min(Math.trunc(Number(params.get('page'))) || 1, pageCount));
  const filterForm = (
    <TripFilters
      trips={trips.data}
      filters={filters}
      onChange={(name, value) => updateFilters({ [name]: value })}
      onReset={resetFilters}
    />
  );
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[17rem_1fr]">
      {isWide
        ? (
          <section className="card p-5" aria-labelledby="filters-title">
            <h2 id="filters-title" className="mb-5 text-xl">{t('trips.filters')}</h2>
            {filterForm}
          </section>
        )
        : (
          <details className="card">
            <summary className="flex items-center gap-2 p-4 font-semibold">
              <SlidersHorizontal size={18} aria-hidden="true" />
              {t('trips.filters')}
            </summary>
            <div className="border-t border-line p-4">{filterForm}</div>
          </details>
        )}
      <div ref={listRef} tabIndex={-1} className="min-w-0 scroll-mt-4 focus:outline-none">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
          <p role="status" className="text-ink-soft">{t('count.trips', { count: shown.length })}</p>
          <label className="flex items-center gap-1 text-sm text-ink-soft">
            {t('trips.sortBy')}
            <select
              className="min-h-10 rounded-lg bg-transparent px-1 font-semibold text-ink"
              value={filters.sort}
              onChange={(event) => updateFilters({ sort: event.target.value })}
            >
              <option value="">{t('trips.sortDeparture')}</option>
              <option value="price">{t('trips.sortPrice')}</option>
              <option value="duration">{t('trips.sortDuration')}</option>
            </select>
          </label>
        </div>
        {shown.length > 0
          ? (
            <>
              <ul className="grid gap-3">
                {shown.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((trip) => (
                  <TripCard key={trip.id} trip={trip} passengers={search.passengers} />
                ))}
              </ul>
              {pageCount > 1 && (
                <Pagination page={page} pageCount={pageCount} onChange={changePage} />
              )}
            </>
          )
          : (
            <div className="card p-6 sm:p-10">
              <h2 className="text-xl">{t('trips.hiddenTitle')}</h2>
              <button type="button" className="button mt-5" onClick={resetFilters}>
                {t('trips.resetFilters')}
              </button>
            </div>
          )}
      </div>
    </div>
  );
}

function DayLink({ search, days, label, icon: Icon }) {
  return (
    <Link
      to={searchUrl({ ...search, date: addDays(search.date, days) })}
      aria-label={label}
      className="grid size-8 place-items-center rounded-full text-brand-deep hover:bg-brand-pale"
    >
      <Icon size={18} aria-hidden="true" />
    </Link>
  );
}

function SearchSummary({ search, fromName, toName, editing, onToggle }) {
  const { t, rich, formatShortDay } = useI18n();
  return (
    <section
      aria-label={t('trips.yourSearch')}
      className="card flex flex-wrap items-center justify-between gap-x-10 gap-y-5 p-5 sm:px-8 sm:py-6"
    >
      <h1 className="flex flex-wrap items-end gap-x-4 text-xl">
        <span>
          <span className="block text-sm font-normal tracking-normal text-ink-soft">
            {t('trip.from')}{' '}
          </span>
          {fromName}
        </span>
        <ArrowRight size={20} className="mb-1.5 text-ink-soft" aria-hidden="true" />
        <span>
          <span className="block text-sm font-normal tracking-normal text-ink-soft">
            {' '}{t('trip.to')}{' '}
          </span>
          {toName}
        </span>
      </h1>
      <dl className="flex flex-wrap items-center gap-x-8 gap-y-3 lg:ml-auto">
        <div>
          <dt className="text-sm text-ink-soft">{t('trips.date')}</dt>
          <dd className="flex items-center gap-1 font-semibold">
            {search.date !== localDate() && (
              <DayLink
                search={search}
                days={-1}
                label={t('trips.previousDay')}
                icon={ChevronLeft}
              />
            )}
            {formatShortDay(toUtc(search.date))}
            <DayLink
              search={search}
              days={1}
              label={t('trips.nextDay')}
              icon={ChevronRight}
            />
          </dd>
        </div>
        <div>
          <dt className="text-sm text-ink-soft">{t('search.passengers')}</dt>
          <dd className="flex min-h-8 items-center font-semibold">{search.passengers}</dd>
        </div>
      </dl>
      <button
        type="button"
        className="button button-accent w-full sm:w-auto"
        aria-expanded={editing}
        onClick={onToggle}
      >
        {editing ? <X size={18} aria-hidden="true" /> : <Pencil size={18} aria-hidden="true" />}
        <span>
          {rich(editing ? 'trips.close' : 'trips.modify', {}, {
            hidden: (text) => <span className="sr-only">{text}</span>,
          })}
        </span>
      </button>
    </section>
  );
}

export function Trips() {
  const { t } = useI18n();
  const [params] = useSearchParams();
  const [editing, setEditing] = useState(false);
  const places = useLoad('locations', api.listLocations);
  const search = readSearch(params);
  const errors = searchErrors(search);

  const nameOf = (id) => places.data?.locations.find((place) => place.id === id)?.name;
  const fromName = nameOf(search.from);
  const toName = nameOf(search.to);
  useTitle(fromName && toName
    ? t('trip.route', { from: fromName, to: toName })
    : t('trips.title'));

  if (Object.keys(errors).length > 0) {
    // A link can have missing or past details. Keep only safe values for the form.
    const passengers = readPassengers(params);
    return (
      <div className="wrap py-10">
        <h1 className="mb-2 text-2xl">{t('trips.invalidTitle')}</h1>
        <p className="mb-6 text-ink-soft">
          {t('trips.invalidText')}
        </p>
        <SearchForm key={params.toString()} initial={{ ...search, passengers }} />
      </div>
    );
  }

  return (
    <div className="wrap py-6 lg:py-8">
      <div className="mb-6 grid gap-4 lg:mb-8">
        <SearchSummary
          search={search}
          fromName={fromName ?? '…'}
          toName={toName ?? '…'}
          editing={editing}
          onToggle={() => setEditing(!editing)}
        />
        {editing && (
          <SearchForm
            key={searchUrl(search)}
            initial={search}
            onSearch={() => setEditing(false)}
          />
        )}
      </div>
      <Results key={searchUrl(search)} search={search} />
    </div>
  );
}
