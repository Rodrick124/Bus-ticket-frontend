import {
  BusFront, Check, Clock, KeyRound, LogIn, Mail, UserPlus, X,
} from 'lucide-react';
import { formatDuration, formatTime, localDate } from '../domain/time.ts';
import { useI18n } from '../state/language.tsx';
import { DelayNote } from './common/DelayNote.tsx';

const tones = {
  done: ['bg-brand-pale text-brand-deep', Check],
  waiting: ['bg-accent-pale text-ink', Clock],
  ended: ['bg-steel text-ink-soft', X],
  signIn: ['bg-brand-pale text-brand-deep', LogIn],
  register: ['bg-brand-pale text-brand-deep', UserPlus],
  email: ['bg-brand-pale text-brand-deep', Mail],
  password: ['bg-brand-pale text-brand-deep', KeyRound],
};

/** The centered heading above the pass, with an optional status icon. */
export function PassHeading({ tone, title, children }) {
  const [style, Icon] = tones[tone] ?? [];
  return (
    <div className="mx-auto mb-8 max-w-2xl text-center lg:mb-10">
      {Icon && (
        <span className={`mx-auto mb-5 grid size-20 place-items-center rounded-full print:hidden ${style}`}>
          <span className="grid size-11 place-items-center rounded-full border-[3px] border-current">
            <Icon size={24} strokeWidth={3} aria-hidden="true" />
          </span>
        </span>
      )}
      <h1 className="text-[clamp(1.875rem,5vw,2.75rem)] leading-tight tracking-[-0.03em]">{title}</h1>
      <div className="mt-3 text-lg text-balance text-ink-soft">{children}</div>
    </div>
  );
}

function Place({ label, place, time, isNextDay, className = '' }) {
  const { t, formatShortDay } = useI18n();
  return (
    <div className={className}>
      <dt className="text-sm text-ink-soft">{label}</dt>
      <dd>
        <span className="block font-semibold @lg:text-xl @lg:tracking-tight">{place.name}</span>
        <span className="block text-sm font-medium tabular-nums">{formatTime(time)}</span>
        <span className="block text-sm text-ink-soft">
          {formatShortDay(time)}
          {isNextDay && (
            <span className="block font-semibold text-ink">{t('format.nextDay')}</span>
          )}
        </span>
      </dd>
    </div>
  );
}

function Route({ trip }) {
  const { t } = useI18n();
  return (
    <div className="@container rounded-xl bg-canvas p-4 sm:p-5">
      <dl className="grid grid-cols-[auto_1fr_auto] gap-2 @lg:gap-5">
        <Place label={t('trip.from')} place={trip.from} time={trip.departure} />
        <div className="self-center text-center">
          <dt className="sr-only">{t('trip.duration')}</dt>
          <dd aria-hidden="true" className="flex items-center gap-1 @lg:gap-2">
            <span className="size-2 flex-none rounded-full bg-brand" />
            <span className="flex-1 border-t border-dotted border-control" />
            <BusFront size={18} className="flex-none" />
            <span className="flex-1 border-t border-dotted border-control" />
            <span className="size-2 flex-none rounded-full border border-brand" />
          </dd>
          <dd className="mt-1 text-sm text-ink-soft">{formatDuration(trip.durationMinutes)}</dd>
        </div>
        <Place
          label={t('trip.to')}
          place={trip.to}
          time={trip.arrival}
          isNextDay={localDate(trip.departure) !== localDate(trip.arrival)}
          className="text-right"
        />
      </dl>
      <DelayNote trip={trip} className="mt-3 text-center" />
    </div>
  );
}

/**
 * The card used at checkout, for a reservation and for a ticket. `fields` is a list of [label,
 * value] pairs, and `children` fill the section after the dashed line. Call it a ticket only once
 * the booking is paid (see `isTicket`); until then it is a reservation with payment due.
 */
export function TripPass({ trip, label, value, valueStyle = '', tag, fields, children }) {
  const { t } = useI18n();
  return (
    <section
      aria-label={t('trip.summary')}
      className="card trip-pass shadow-[0_0.5rem_1.5rem_rgb(11_79_60/0.07)]"
    >
      <div className="min-w-0 p-5 sm:p-8">
        <div className="mb-7 flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-sm text-ink-soft">{label}</p>
            <p className={`text-xl font-semibold tracking-tight ${valueStyle}`}>{value}</p>
          </div>
          {tag}
        </div>
        <dl className="mb-7 grid gap-x-6 gap-y-5 sm:grid-cols-2">
          {fields.map(([name, content]) => (
            <div key={name} className="min-w-0">
              <dt className="text-sm text-ink-soft">{name}</dt>
              <dd className="font-semibold break-words">{content}</dd>
            </div>
          ))}
        </dl>
        <Route trip={trip} />
      </div>
      <div className="trip-pass-stub">{children}</div>
    </section>
  );
}

/** The navy banner below the pass, with the most useful next step. */
export function PassBanner({ icon: Icon, title, action, children }) {
  return (
    <section className="pass-banner flex flex-wrap items-center gap-x-5 gap-y-4 rounded-2xl bg-ink p-5 text-white sm:px-8 sm:py-6 [&_:focus-visible]:outline-sunrise">
      <span className="grid size-12 flex-none place-items-center rounded-xl bg-sunrise text-ink">
        <Icon size={24} strokeWidth={1.75} aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1 basis-56">
        <h2 className="text-lg">{title}</h2>
        <p className="text-sm text-white/85">{children}</p>
      </div>
      {action}
    </section>
  );
}
