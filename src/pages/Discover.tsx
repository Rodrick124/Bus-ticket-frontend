// Public pages for finding your way around: routes, operators, about and contact.
import { ArrowRight, BusFront, ChevronRight, Clock, MapPin } from 'lucide-react';
import { Link, useParams } from 'react-router';
import { api } from '../api/index.js';
import { EmptyState } from '../components/common/EmptyState.tsx';
import { LoadError, Loading } from '../components/ui.jsx';
import { config } from '../config.ts';
import { searchUrl } from '../domain/search.ts';
import { addDays, formatDuration, localDate } from '../domain/time.ts';
import { useLoad, useTitle } from '../hooks.js';
import { useI18n } from '../state/language.tsx';
import type { IsoTime, Place, Translated } from '../types/domain.ts';
import { MessagePage, SupportDetails } from './Info.jsx';

export interface RouteSummary {
  from: string;
  to: string;
  /** Popular routes give the next bus instead. */
  durationMinutes?: number;
  nextDeparture?: IsoTime;
  /** The lowest seat price, or null when it is not known yet. */
  price: number | null;
  operators?: number;
}

export interface OperatorSummary {
  id: string;
  name: string;
  /** Plain text from the backend, or text in each language in the demo. */
  description: string | Translated | null;
  city: string | null;
  logo: string | null;
  /** Null when the backend does not say. */
  routeCount: number | null;
}

interface OperatorProfile extends OperatorSummary {
  routes: (RouteSummary & { fromName: string, toName: string })[];
}

interface Locations {
  locations: Place[];
  routes: RouteSummary[];
}

/** Search the trips on a route, on the day of the next bus or else tomorrow. */
const routeUrl = ({ from, to, nextDeparture }: RouteSummary) => searchUrl({
  from,
  to,
  date: nextDeparture ? localDate(nextDeparture) : addDays(localDate(), 1),
  passengers: config.minPassengers,
});

export function RouteLink({ route, fromName, toName }: {
  route: RouteSummary, fromName: string, toName: string,
}) {
  const { t, formatMoney, formatDateTime } = useI18n();
  return (
    <Link
      to={routeUrl(route)}
      className="flex h-full items-center justify-between gap-4 px-5 py-4 -outline-offset-2 hover:bg-brand-pale sm:px-6"
    >
      <span className="min-w-0">
        <span className="sr-only">{t('trip.route', { from: fromName, to: toName })}</span>
        <span aria-hidden="true" className="flex flex-wrap items-center gap-x-2 text-lg font-semibold">
          {fromName}
          <ArrowRight size={16} className="text-ink-soft" />
          {toName}
        </span>
        <span className="flex flex-wrap gap-x-4 text-sm text-ink-soft">
          <span className="flex items-center gap-1.5">
            <Clock size={14} aria-hidden="true" />
            {route.durationMinutes !== undefined
              && t('home.about', { duration: formatDuration(route.durationMinutes) })}
            {route.nextDeparture
              && t('home.nextBus', { date: formatDateTime(route.nextDeparture) })}
          </span>
          {route.operators !== undefined && (
            <span className="flex items-center gap-1.5">
              <BusFront size={14} aria-hidden="true" />
              {t('home.operatorsOnRoute', { count: route.operators })}
            </span>
          )}
        </span>
      </span>
      <span className="flex flex-none items-center gap-3">
        <span className="text-sm font-medium">
          {route.price === null
            ? t('operators.noPrice')
            : t('home.fromPrice', { price: formatMoney(route.price) })}
        </span>
        <ChevronRight size={18} className="text-brand-deep" aria-hidden="true" />
      </span>
    </Link>
  );
}

export function RoutesPage() {
  const { t } = useI18n();
  useTitle(t('routesPage.title'));
  const places = useLoad('locations', api.listLocations!);
  const data = places.data as Locations | undefined;

  let body;
  if (places.loading && !data) body = <Loading>{t('routesPage.loading')}</Loading>;
  else if (places.error || !data) {
    body = <LoadError error={places.error} onRetry={places.reload} title={t('routesPage.failed')} />;
  } else if (!data.routes.length) body = <EmptyState title={t('routesPage.none')} />;
  else {
    const nameOf = (id: string) => data.locations.find((place) => place.id === id)?.name ?? id;
    const origins = data.locations.filter((place) =>
      data.routes.some((route) => route.from === place.id));
    body = (
      <div className="grid gap-8">
        {origins.map((origin) => (
          <section key={origin.id} aria-labelledby={`from-${origin.id}`}>
            <h2 id={`from-${origin.id}`} className="mb-3 flex items-center gap-2 text-xl">
              <MapPin size={20} className="text-brand-deep" aria-hidden="true" />
              {t('routesPage.fromCity', { city: origin.name })}
            </h2>
            <ul className="card grid overflow-hidden md:grid-cols-2">
              {data.routes.filter((route) => route.from === origin.id).map((route) => (
                <li key={route.to} className="-mb-px border-b border-line md:odd:border-r">
                  <RouteLink route={route} fromName={origin.name} toName={nameOf(route.to)} />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    );
  }

  return (
    <div className="wrap py-10 lg:py-14">
      <h1 className="text-2xl">{t('routesPage.title')}</h1>
      <p className="mt-2 mb-8 max-w-[60ch] text-ink-soft">{t('routesPage.intro')}</p>
      {body}
    </div>
  );
}

/** The operator's logo, or its first letter when it has none. */
function OperatorMark({ operator, size = 'size-12' }: { operator: OperatorSummary, size?: string }) {
  if (operator.logo) {
    return (
      <img src={operator.logo} alt="" className={`${size} flex-none rounded-2xl object-cover`} />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={`${size} grid flex-none place-items-center rounded-2xl bg-brand-pale text-xl font-semibold text-brand-deep`}
    >
      {operator.name.slice(0, 1).toUpperCase()}
    </span>
  );
}

/** `headingLevel` keeps headings in order: 2 under a page title, 3 inside a section. */
export function OperatorCards({ operators, headingLevel = 2 }: {
  operators: OperatorSummary[], headingLevel?: 2 | 3,
}) {
  const { t, localized } = useI18n();
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  return (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {operators.map((operator) => (
        <li key={operator.id} className="card relative flex flex-col gap-3 p-5 hover:border-brand">
          <div className="flex items-center gap-3">
            <OperatorMark operator={operator} />
            <div className="min-w-0">
              <Heading className="text-lg">
                <Link
                  to={`/operators/${operator.id}`}
                  className="after:absolute after:inset-0 after:rounded-2xl"
                  aria-label={t('operators.view', { name: operator.name })}
                >
                  {operator.name}
                </Link>
              </Heading>
              {operator.city && (
                <p className="text-sm text-ink-soft">
                  {t('operators.basedIn', { city: operator.city })}
                </p>
              )}
            </div>
          </div>
          {operator.description && (
            <p className="line-clamp-3 text-ink-soft">{localized(operator.description)}</p>
          )}
          {operator.routeCount !== null && (
            <p className="mt-auto text-sm font-semibold text-brand-deep">
              {t('operators.routeCount', { count: operator.routeCount })}
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}

export function Operators() {
  const { t } = useI18n();
  useTitle(t('operators.title'));
  const list = useLoad('operators', api.listOperators);
  const operators = list.data as OperatorSummary[] | undefined;

  let body;
  if (list.loading && !operators) body = <Loading>{t('operators.loading')}</Loading>;
  else if (list.error || !operators) {
    body = <LoadError error={list.error} onRetry={list.reload} title={t('operators.failed')} />;
  } else if (!operators.length) body = <EmptyState title={t('operators.none')} />;
  else body = <OperatorCards operators={operators} />;

  return (
    <div className="wrap py-10 lg:py-14">
      <h1 className="text-2xl">{t('operators.title')}</h1>
      <p className="mt-2 mb-8 max-w-[60ch] text-ink-soft">{t('operators.intro')}</p>
      {body}
    </div>
  );
}

export function OperatorPage() {
  const { t, localized } = useI18n();
  const { operatorId = '' } = useParams();
  const result = useLoad(`operator-${operatorId}`, () => api.getOperator(operatorId));
  const operator = result.data as OperatorProfile | undefined;
  useTitle(operator?.name ?? t('operators.title'));

  let body;
  if (result.loading && !operator) body = <Loading>{t('operators.loading')}</Loading>;
  else if (result.error || !operator) {
    body = (
      <LoadError
        error={result.error}
        onRetry={result.reload}
        heading={t('operators.title')}
        title={t('operators.failed')}
      />
    );
  } else {
    body = (
      <>
        <div className="flex flex-wrap items-center gap-4">
          <OperatorMark operator={operator} size="size-16" />
          <div>
            <h1 className="text-2xl">{operator.name}</h1>
            {operator.city && (
              <p className="text-ink-soft">{t('operators.basedIn', { city: operator.city })}</p>
            )}
          </div>
        </div>
        {operator.description && (
          <p className="mt-5 max-w-[65ch] text-lg">{localized(operator.description)}</p>
        )}
        <section className="mt-10" aria-labelledby="operator-routes">
          <h2 id="operator-routes" className="mb-3 text-xl">{t('operators.routes')}</h2>
          {operator.routes.length
            ? (
              <ul className="card grid overflow-hidden md:grid-cols-2">
                {operator.routes.map((route) => (
                  <li key={`${route.from} ${route.to}`} className="-mb-px border-b border-line md:odd:border-r">
                    <RouteLink route={route} fromName={route.fromName} toName={route.toName} />
                  </li>
                ))}
              </ul>
            )
            : <p className="text-ink-soft">{t('operators.noRoutes')}</p>}
        </section>
      </>
    );
  }

  return (
    <div className="wrap py-10 lg:py-14">
      <Link to="/operators" className="link mb-6 inline-block">{t('operators.allOperators')}</Link>
      {body}
    </div>
  );
}

export function About() {
  const { t } = useI18n();
  const product = config.productName;
  return (
    <MessagePage title={t('about.title', { product })}>
      <p className="mt-4 text-lg">{t('about.intro', { product })}</p>
      <h2 className="mt-8 text-xl">{t('about.travelersTitle')}</h2>
      <p className="mt-2 text-ink-soft">{t('about.travelersText')}</p>
      <Link className="button mt-4" to="/register">{t('about.register')}</Link>
      <h2 className="mt-8 text-xl">{t('about.operatorsTitle')}</h2>
      <p className="mt-2 text-ink-soft">{t('about.operatorsText')}</p>
      <Link className="button button-quiet mt-4" to="/apply-operator">{t('about.apply')}</Link>
    </MessagePage>
  );
}

export function Contact() {
  const { t } = useI18n();
  return (
    <MessagePage title={t('contact.title')}>
      <p className="mt-4 text-ink-soft">{t('contact.intro')}</p>
      <SupportDetails />
      <h2 className="mt-8 text-xl">{t('contact.helpTitle')}</h2>
      <p className="mt-2 text-ink-soft">{t('contact.helpText')}</p>
      <Link className="button mt-4" to="/help">{t('contact.helpLink')}</Link>
    </MessagePage>
  );
}
