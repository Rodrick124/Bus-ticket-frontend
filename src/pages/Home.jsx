import {
  Armchair, ChevronRight, Languages, Scale, Smartphone,
} from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { api } from '../api/index.js';
import { BusPlan, seatPlace } from '../components/BusPlan.jsx';
import { SearchForm } from '../components/SearchForm.jsx';
import { Field, Loading } from '../components/ui.jsx';
import { config } from '../config.ts';
import { buildSeats, layouts } from '../domain/layouts.ts';
import { searchUrl } from '../domain/search.ts';
import { addDays, formatDuration, localDate } from '../domain/time.ts';
import { useLoad, useTitle } from '../hooks.js';
import { useI18n } from '../state/language.tsx';
import { OperatorCards, RouteLink } from './Discover.tsx';
import { Question, topics } from './Info.jsx';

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
  const { t, formatMoney } = useI18n();
  const [chosen, setFrom] = useState('douala');
  const { data, loading } = useLoad('locations', api.listLocations);
  // The search form above already shows an error and a way to retry.
  if (!data) {
    return loading
      ? <div className="wrap"><Loading>{t('home.loadingRoutes')}</Loading></div>
      : null;
  }

  if (!data.routes.length) return null;
  const from = data.routes.some((route) => route.from === chosen) ? chosen : data.routes[0].from;
  const origins = new Set(data.routes.map((route) => route.from));
  const nameOf = (id) => data.locations.find((place) => place.id === id).name;
  const date = addDays(localDate(), 1);
  return (
    <section className="wrap py-16 lg:py-24" aria-labelledby="routes-title">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-5">
        <div>
          <h2 id="routes-title" className="text-2xl">{t('home.destinations')}</h2>
          <p className="mt-2 text-ink-soft">{t('home.destinationsIntro')}</p>
        </div>
        <Field
          as="select"
          label={t('home.leavingFrom')}
          className="w-full sm:w-60"
          value={from}
          onChange={(event) => setFrom(event.target.value)}
        >
          {data.locations.filter((place) => origins.has(place.id)).map((place) => (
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
                  {t('home.about', { duration: formatDuration(route.durationMinutes) })}
                  {' · '}
                  {t('home.operatorsOnRoute', { count: route.operators })}
                </span>
              </span>
              <span className="flex items-center gap-3">
                <span className="text-sm font-medium">
                  {route.price === null
                    ? t('home.seeTrips')
                    : t('home.fromPrice', { price: formatMoney(route.price) })}
                </span>
                <ChevronRight size={18} className="text-brand-deep" aria-hidden="true" />
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <Link className="link mt-4 inline-block" to="/routes">{t('home.allRoutes')}</Link>
    </section>
  );
}

/**
 * What people book most, with real prices. The demo has no bookings to count, so it shows every
 * route. That is also what visitors get while nothing is on sale, or if this can't load.
 */
function PopularRoutes() {
  const { t } = useI18n();
  const { data, loading } = useLoad(config.live ? 'popular-routes' : null, () => api.listPopularRoutes());
  if (loading) return <div className="wrap"><Loading>{t('home.loadingRoutes')}</Loading></div>;
  if (!data?.length) return <Destinations />;
  return (
    <section className="wrap py-16 lg:py-24" aria-labelledby="routes-title">
      <h2 id="routes-title" className="text-2xl">{t('home.popularTitle')}</h2>
      <p className="mt-2 mb-8 text-ink-soft">{t('home.popularIntro')}</p>
      <ul className="card grid overflow-hidden md:grid-cols-2">
        {data.map((route) => (
          <li key={`${route.from} ${route.to}`} className="-mb-px border-b border-line md:odd:border-r">
            <RouteLink route={route} fromName={route.fromName} toName={route.toName} />
          </li>
        ))}
      </ul>
      <Link className="link mt-4 inline-block" to="/routes">{t('home.allRoutes')}</Link>
    </section>
  );
}

const FEATURED = 3;

function FeaturedOperators() {
  const { t } = useI18n();
  const { data } = useLoad('operators', api.listOperators);
  // Leave the section out if it can't load: the rest of the page still works.
  if (!data?.length) return null;
  return (
    <section className="border-t border-line bg-white" aria-labelledby="operators-title">
      <div className="wrap py-16 lg:py-20">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 id="operators-title" className="text-2xl">{t('home.featuredTitle')}</h2>
            <p className="mt-2 text-ink-soft">{t('home.featuredIntro')}</p>
          </div>
          <Link className="link" to="/operators">{t('home.allOperators')}</Link>
        </div>
        <OperatorCards operators={data.slice(0, FEATURED)} headingLevel={3} />
      </div>
    </section>
  );
}

const reasons = [
  [Scale, 'home.why1Title', 'home.why1Text'],
  [Armchair, 'home.why2Title', 'home.why2Text'],
  [Smartphone, 'home.why3Title', 'home.why3Text'],
  [Languages, 'home.why4Title', 'home.why4Text'],
];

function WhyChooseUs() {
  const { t } = useI18n();
  return (
    <section className="wrap py-16 lg:py-20" aria-labelledby="why-title">
      <h2 id="why-title" className="text-2xl">{t('home.whyTitle')}</h2>
      <ul className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {reasons.map(([Icon, title, text]) => (
          <li key={title} className="card p-5">
            <span className="grid size-11 place-items-center rounded-xl bg-brand-pale text-brand-deep">
              <Icon size={22} strokeWidth={1.75} aria-hidden="true" />
            </span>
            <h3 className="mt-4 text-lg">{t(title)}</h3>
            <p className="mt-1 text-ink-soft">{t(text)}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The first question from each Help topic. */
const questions = topics.map(([, list]) => list[0]);

function Faq() {
  const { t } = useI18n();
  return (
    <section className="border-t border-line bg-white" aria-labelledby="faq-title">
      <div className="wrap grid gap-8 py-16 lg:grid-cols-[1fr_2fr] lg:py-20">
        <div>
          <h2 id="faq-title" className="text-2xl">{t('home.faqTitle')}</h2>
          <Link className="link mt-3 inline-block" to="/help">{t('home.allQuestions')}</Link>
        </div>
        <div className="card divide-y divide-line">
          {questions.map(([question, answer]) => (
            <Question key={question} question={question} answer={answer} />
          ))}
        </div>
      </div>
    </section>
  );
}

function ContactBanner() {
  const { t } = useI18n();
  return (
    <section className="wrap py-16 lg:py-20" aria-labelledby="contact-cta">
      <div className="flex flex-wrap items-center justify-between gap-6 rounded-3xl bg-brand-pale p-6 sm:p-10">
        <div>
          <h2 id="contact-cta" className="text-2xl">{t('home.contactTitle')}</h2>
          <p className="mt-2 text-ink-soft">{t('home.contactText')}</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link className="button" to="/help">{t('common.help')}</Link>
          <Link className="button button-quiet" to="/contact">{t('common.contact')}</Link>
        </div>
      </div>
    </section>
  );
}

const steps = [
  ['home.step1Title', 'home.step1Text'],
  config.payOnline
    ? ['home.step2Title', 'home.step2Text']
    : ['home.step2TitleCash', 'home.step2TextCash'],
  ['home.step3Title', 'home.step3Text'],
];

export function Home() {
  const { t } = useI18n();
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
              {t('home.title')}
            </h1>
            <p className="mt-5 max-w-[44ch] text-lg text-ink-soft">
              {t(config.payOnline ? 'home.intro' : 'home.introCash')}
            </p>
          </div>
          <HeroPhoto passengers={passengers} />
        </div>
        <div className="mt-6 lg:mt-8">
          <SearchForm initial={initialSearch} onPassengersChange={setPassengers} />
        </div>
      </section>

      <PopularRoutes />

      <section className="border-t border-line bg-white" aria-labelledby="how-title">
        <div className="wrap py-16 lg:py-20">
          <h2 id="how-title" className="text-2xl">{t('home.howTitle')}</h2>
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
                  <h3 className="pt-1 text-lg">{t(title)}</h3>
                  <p className="mt-1 max-w-[38ch] text-ink-soft">{t(text)}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <WhyChooseUs />
      <FeaturedOperators />
      <Faq />
      <ContactBanner />
    </>
  );
}
