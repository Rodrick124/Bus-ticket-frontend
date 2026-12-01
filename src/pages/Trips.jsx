import { ArrowRight, ChevronLeft, ChevronRight, Pencil, SlidersHorizontal, X } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { api } from '../api/index.js';
import { SearchForm } from '../components/SearchForm.jsx';
import { TripCard } from '../components/TripCard.jsx';
import { TripFilters } from '../components/TripFilters.jsx';
import { LoadError, Loading } from '../components/ui.jsx';
import { plural } from '../domain/booking.js';
import {
  filterTrips, readPassengers, readSearch, searchErrors, searchUrl,
} from '../domain/search.js';
import { addDays, formatShortDay, localDate, toUtc } from '../domain/time.js';
import { useLoad, useMediaQuery, useTitle } from '../hooks.js';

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

function Results({ search }) {
  const [params, setParams] = useSearchParams();
  const isWide = useMediaQuery('(min-width: 64rem)');
  const trips = useLoad(searchUrl(search), () => api.searchTrips(search));
  const [filters, setFilters] = useState(() => readFilters(params));

  // State responds at once. The address is a copy that survives a reload or going back.
  function updateFilters(changes) {
    const next = { ...filters, ...changes };
    setFilters(next);
    setParams(withFilters(search, next), { replace: true });
  }

  const resetFilters = () =>
    updateFilters({ dayPart: [], travelClass: [], agency: [], maxPrice: '' });

  if (trips.loading) return <Loading>Finding trips</Loading>;
  if (trips.error) {
    return <LoadError error={trips.error} onRetry={trips.reload} title="The trips did not load" />;
  }
  if (!trips.data.length) {
    return (
      <div className="card p-6 sm:p-10">
        <h2 className="text-xl">No trips match this search</h2>
        <p className="mt-2 max-w-[60ch] text-ink-soft">
          There may be no trips on this route that day, booking may have closed, or there may not be
          enough space left. Try another day, route or number of passengers.
        </p>
        <Link
          className="button mt-6"
          to={searchUrl({ ...search, date: addDays(search.date, 1) })}
        >
          See trips for the next day
        </Link>
      </div>
    );
  }

  const shown = filterTrips(trips.data, filters);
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
            <h2 id="filters-title" className="mb-5 text-xl">Filters</h2>
            {filterForm}
          </section>
        )
        : (
          <details className="card">
            <summary className="flex items-center gap-2 p-4 font-semibold">
              <SlidersHorizontal size={18} aria-hidden="true" />
              Filters
            </summary>
            <div className="border-t border-line p-4">{filterForm}</div>
          </details>
        )}
      <div className="min-w-0">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
          <p role="status" className="text-ink-soft">{plural(shown.length, 'trip')}</p>
          <label className="flex items-center gap-1 text-sm text-ink-soft">
            Sort by
            <select
              className="min-h-10 rounded-lg bg-transparent px-1 font-semibold text-ink"
              value={filters.sort}
              onChange={(event) => updateFilters({ sort: event.target.value })}
            >
              <option value="">Earliest first</option>
              <option value="price">Cheapest first</option>
              <option value="duration">Shortest first</option>
            </select>
          </label>
        </div>
        {shown.length > 0
          ? (
            <ul className="grid gap-4">
              {shown.map((trip) => (
                <TripCard key={trip.id} trip={trip} passengers={search.passengers} />
              ))}
            </ul>
          )
          : (
            <div className="card p-6 sm:p-10">
              <h2 className="text-xl">Your filters hide all the trips</h2>
              <button type="button" className="button mt-5" onClick={resetFilters}>
                Reset filters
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
  return (
    <section
      aria-label="Your search"
      className="card flex flex-wrap items-center justify-between gap-x-10 gap-y-5 p-5 sm:px-8 sm:py-6"
    >
      <h1 className="flex flex-wrap items-end gap-x-4 text-xl">
        <span>
          <span className="block text-sm font-normal tracking-normal text-ink-soft">From </span>
          {fromName}
        </span>
        <ArrowRight size={20} className="mb-1.5 text-ink-soft" aria-hidden="true" />
        <span>
          <span className="block text-sm font-normal tracking-normal text-ink-soft"> To </span>
          {toName}
        </span>
      </h1>
      <dl className="flex flex-wrap items-center gap-x-8 gap-y-3 lg:ml-auto">
        <div>
          <dt className="text-sm text-ink-soft">Date</dt>
          <dd className="flex items-center gap-1 font-semibold">
            {search.date !== localDate() && (
              <DayLink search={search} days={-1} label="Previous day" icon={ChevronLeft} />
            )}
            {formatShortDay(toUtc(search.date))}
            <DayLink search={search} days={1} label="Next day" icon={ChevronRight} />
          </dd>
        </div>
        <div>
          <dt className="text-sm text-ink-soft">Passengers</dt>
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
        {editing ? 'Close' : 'Modify'}
        <span className="sr-only"> search</span>
      </button>
    </section>
  );
}

export function Trips() {
  const [params] = useSearchParams();
  const [editing, setEditing] = useState(false);
  const places = useLoad('locations', api.listLocations);
  const search = readSearch(params);
  const errors = searchErrors(search);

  const nameOf = (id) => places.data?.locations.find((place) => place.id === id)?.name;
  const fromName = nameOf(search.from);
  const toName = nameOf(search.to);
  useTitle(fromName && toName ? `${fromName} to ${toName}` : 'Trips');

  if (Object.keys(errors).length > 0) {
    // A link can have missing or past details. Keep only safe values for the form.
    const passengers = readPassengers(params);
    return (
      <div className="wrap py-10">
        <h1 className="mb-2 text-2xl">Search for a trip</h1>
        <p className="mb-6 text-ink-soft">
          This search is incomplete or its date has passed. Check the details.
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
