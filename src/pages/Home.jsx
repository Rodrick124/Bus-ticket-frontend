import { ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { api } from '../api/index.js';
import { BusPlan, seatPlace } from '../components/BusPlan.jsx';
import { SearchForm } from '../components/SearchForm.jsx';
import { Field, Loading } from '../components/ui.jsx';
import { config } from '../config.js';
import { formatMoney } from '../domain/booking.js';
import { buildSeats, layouts } from '../domain/layouts.js';
import { searchUrl } from '../domain/search.js';
import { addDays, formatDuration, localDate } from '../domain/time.js';
import { useLoad, useTitle } from '../hooks.js';

const heroLayout = { ...layouts.vip, rows: 18 };
const heroSeats = buildSeats(heroLayout);

/** Decoration that fills one seat for each passenger chosen in the search form. */
function HeroPhoto({ passengers }) {
  return (
    <div className="hero-photo" aria-hidden="true">
      <img src="/photos/evening.webp" alt="" width="960" height="641" />
      <BusPlan layout={heroLayout} facing="right" labels={false}>
        {heroSeats.map((seat, index) => (
          <span
            key={seat.id}
            className="seat"
            data-status={index < passengers ? 'yours' : 'free'}
            style={seatPlace(seat, heroLayout, 'right')}
          >
            {index < passengers && seat.id}
          </span>
        ))}
      </BusPlan>
    </div>
  );
}

function Destinations() {
  const [from, setFrom] = useState('douala');
  const { data, loading } = useLoad('locations', api.listLocations);
  // The search form above already shows an error and a way to retry.
  if (!data) return loading ? <div className="wrap"><Loading>Loading routes</Loading></div> : null;

  const nameOf = (id) => data.locations.find((place) => place.id === id).name;
  const date = addDays(localDate(), 1);
  return (
    <section className="wrap py-16 lg:py-24" aria-labelledby="routes-title">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-5">
        <div>
          <h2 id="routes-title" className="text-2xl">Where can you go?</h2>
          <p className="mt-2 text-ink-soft">Choose a destination to see tomorrow’s trips.</p>
        </div>
        <Field
          as="select"
          label="Leaving from"
          className="w-full sm:w-60"
          value={from}
          onChange={(event) => setFrom(event.target.value)}
        >
          {data.locations.map((place) => (
            <option key={place.id} value={place.id}>{place.name}</option>
          ))}
        </Field>
      </div>
      <ul className="card grid overflow-hidden sm:grid-cols-2">
        {data.routes.filter((route) => route.from === from).map((route) => (
          <li key={route.to} className="-mb-px border-b border-line sm:odd:border-r">
            <Link
              to={searchUrl({
                from, to: route.to, date, passengers: config.minPassengers,
              })}
              className="flex h-full items-center justify-between gap-4 px-5 py-5 -outline-offset-2 hover:bg-brand-pale sm:px-7"
            >
              <span>
                <span className="block text-lg font-semibold">{nameOf(route.to)}</span>
                <span className="text-sm text-ink-soft">
                  About {formatDuration(route.durationMinutes)}
                </span>
              </span>
              <span className="flex items-center gap-3">
                <span className="text-sm font-medium">From {formatMoney(route.price)}</span>
                <ChevronRight size={18} className="text-brand-deep" aria-hidden="true" />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

const steps = [
  ['Reserve your seat', 'Choose a trip and pick the exact seat you want. You don’t pay online.'],
  ['Pay at the agency', 'Pay before the deadline on your reservation. If you don’t, your seat is released.'],
  ['Travel', 'Give the agency your booking reference. They check it against their passenger list.'],
];

export function Home() {
  useTitle('');
  const [passengers, setPassengers] = useState(config.minPassengers);
  const [initialSearch] = useState(() => ({
    from: 'douala', to: 'yaounde', date: addDays(localDate(), 1), passengers,
  }));

  return (
    <>
      <section className="wrap pt-8 lg:pt-12">
        <div className="grid items-center gap-8 lg:grid-cols-2 lg:gap-14">
          <div>
            <h1 className="text-[clamp(2.25rem,4.4vw,3.75rem)] leading-[1.08] tracking-[-0.035em]">
              Choose your bus seat before you get to the agency
            </h1>
            <p className="mt-5 max-w-[44ch] text-lg text-ink-soft">
              Compare intercity trips in Cameroon and reserve your seat. Pay at the agency counter.
            </p>
          </div>
          <HeroPhoto passengers={passengers} />
        </div>
        <div className="mt-6 lg:mt-8">
          <SearchForm initial={initialSearch} onPassengersChange={setPassengers} />
        </div>
      </section>

      <Destinations />

      <section className="border-t border-line bg-white" aria-labelledby="how-title">
        <div className="wrap py-16 lg:py-20">
          <h2 id="how-title" className="text-2xl">How to book and pay</h2>
          <ol className="mt-8 grid gap-8 md:grid-cols-3 md:gap-12">
            {steps.map(([title, text], index) => (
              <li key={title} className="flex gap-4">
                <span
                  aria-hidden="true"
                  className="grid size-9 flex-none place-items-center rounded-full bg-brand-pale font-semibold text-brand-deep"
                >
                  {index + 1}
                </span>
                <div>
                  <h3 className="pt-1 text-lg">{title}</h3>
                  <p className="mt-1 max-w-[38ch] text-ink-soft">{text}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>
    </>
  );
}
