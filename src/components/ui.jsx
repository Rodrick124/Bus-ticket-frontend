import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useId } from 'react';
import { Link } from 'react-router';
import { isNotFound } from '../api/error.ts';
import { config } from '../config.ts';
import { formatTime, localDate } from '../domain/time.ts';
import { useI18n } from '../state/language.tsx';
import { DelayNote } from './common/DelayNote.tsx';

/**
 * `error` is a code from the validation rules or the API.
 * @param {{ label: string, error?: string, hint?: string, as?: string, className?: string,
 *   [prop: string]: unknown }} props
 */
export function Field({ label, error, hint, as: Control = 'input', className = '', ...props }) {
  const { fieldError } = useI18n();
  const id = useId();
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ');
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium">{label}</label>
      {hint && <p id={`${id}-hint`} className="mb-1 text-sm text-ink-soft">{hint}</p>}
      <Control
        id={id}
        className="input"
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
        {...props}
      />
      {error && (
        <p id={`${id}-error`} className="mt-1.5 text-sm font-medium text-alert">
          {fieldError(error)}
        </p>
      )}
    </div>
  );
}

/** @param {{ title: string, children?: import('react').ReactNode }} props */
export function Alert({ title, children }) {
  return (
    <div role="alert" className="rounded-xl border border-alert/40 bg-alert-pale p-4">
      <p className="font-semibold">{title}</p>
      {children && <div className="mt-1">{children}</div>}
    </div>
  );
}

/**
 * Explain an error from a request. Server errors have a code with its own message. Connection
 * errors don't, so they use `title` and `advice`.
 * @param {{ error: { code?: string, message?: string }, title: string, advice?: string }} props
 */
export function ErrorAlert({ error, title, advice }) {
  const { t, errorMessage } = useI18n();
  if (error.code) return <Alert title={errorMessage(error)} />;
  return <Alert title={title}><p>{advice ?? t('common.checkConnection')}</p></Alert>;
}

/**
 * Review-only controls, kept visually separate from the product.
 * @param {{ shown?: boolean, children?: import('react').ReactNode }} props
 */
export function PreviewTool({ shown = config.preview, children }) {
  const { t } = useI18n();
  if (!shown) return null;
  return (
    <div className="rounded-xl border border-dashed border-control p-4 text-sm">
      <p className="font-semibold">{t('common.previewOnly')}</p>
      {children}
    </div>
  );
}

/** @param {{ children?: import('react').ReactNode }} props */
export function Loading({ children }) {
  const { t } = useI18n();
  return (
    <p role="status" className="py-10 text-lg text-ink-soft">{children ?? t('common.loading')}</p>
  );
}

/**
 * Shown when a page cannot load its data. Retrying will not help if the item does not exist.
 * @param {{ error: { code?: string, message?: string }, onRetry: () => void, heading?: string,
 *   title?: string }} props
 */
export function LoadError({ error, onRetry, heading, title }) {
  const { t } = useI18n();
  return (
    <div className="max-w-xl py-6">
      {heading && <h1 className="mb-5 text-2xl">{heading}</h1>}
      <ErrorAlert error={error} title={title ?? t('common.loadFailed')} />
      <div className="mt-4">
        {isNotFound(error)
          ? <Link to="/" className="button">{t('common.searchTrip')}</Link>
          : (
            <button type="button" className="button" onClick={onRetry}>
              {t('common.tryAgain')}
            </button>
          )}
      </div>
    </div>
  );
}

function TripTime({ label, time, note }) {
  const { formatShortDay } = useI18n();
  return (
    <div>
      <dt className="text-sm text-ink-soft">{label}</dt>
      <dd>
        <span className="block text-xl font-semibold tracking-tight tabular-nums">
          {formatTime(time)}
        </span>
        <span className={`block text-sm ${note ? 'font-semibold' : 'text-ink-soft'}`}>
          {formatShortDay(time)}
        </span>
        {note && <span className="block text-sm font-semibold">{note}</span>}
      </dd>
    </div>
  );
}

export function TripTimes({ trip, className = '' }) {
  const { t } = useI18n();
  const isNextDay = localDate(trip.departure) !== localDate(trip.arrival);
  return (
    <div className={className}>
      <dl className="flex gap-8">
        <TripTime label={t('trip.leavesPlace', { place: trip.from.name })} time={trip.departure} />
        <TripTime
          label={t('trip.arrivesPlace', { place: trip.to.name })}
          time={trip.arrival}
          note={isNextDay ? t('format.nextDay') : ''}
        />
      </dl>
      <DelayNote trip={trip} className="mt-3" />
    </div>
  );
}

export function PriceSummary({ seatCount, subtotal, fee, total }) {
  const { t, formatMoney } = useI18n();
  return (
    <dl className="grid grid-cols-[1fr_auto] gap-y-2 tabular-nums">
      <dt>{t('count.seats', { count: seatCount })}</dt>
      <dd className="text-right">{formatMoney(subtotal)}</dd>
      {fee > 0 && (
        <>
          <dt>{t('price.serviceFee')}</dt>
          <dd className="text-right">{formatMoney(fee)}</dd>
        </>
      )}
      <dt className="mt-1 border-t border-line pt-3 text-lg font-semibold">{t('price.total')}</dt>
      <dd className="mt-1 border-t border-line pt-3 text-right text-lg font-semibold">
        {formatMoney(total)}
      </dd>
    </dl>
  );
}

const statusStyles = {
  reserved: 'bg-accent-deep text-white',
  paid: 'bg-brand-deep text-white',
  cancelled: 'bg-steel',
  expired: 'bg-steel',
  draft: 'bg-steel',
};

export function StatusTag({ status }) {
  const { t } = useI18n();
  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-semibold ${statusStyles[status]}`}
    >
      <span className="size-2 rounded-full bg-current" aria-hidden="true" />
      {t(`status.${status}`)}
    </span>
  );
}

/**
 * The page numbers to show: the first, the last and those around the current one. A gap is null.
 * There are never more than seven, so the row keeps its width.
 * @param {number} page
 * @param {number} pageCount
 * @returns {(number | null)[]}
 */
export function pageNumbers(page, pageCount) {
  const range = (from, to) => Array.from({ length: to - from + 1 }, (_, index) => from + index);
  if (pageCount <= 7) return range(1, pageCount);
  if (page <= 4) return [...range(1, 5), null, pageCount];
  if (page >= pageCount - 3) return [1, null, ...range(pageCount - 4, pageCount)];
  return [1, null, page - 1, page, page + 1, null, pageCount];
}

/**
 * Give each a `label` when a page has more than one.
 * @param {{ page: number, pageCount: number, onChange: (page: number) => void, label?: string }} props
 */
export function Pagination({ page, pageCount, onChange, label }) {
  const { t } = useI18n();
  const arrow = 'grid size-8 place-items-center rounded-full text-brand-deep hover:bg-brand-pale disabled:text-control disabled:hover:bg-transparent sm:size-10';
  return (
    <nav aria-label={label ?? t('trips.pages')} className="mt-6 flex flex-wrap justify-center sm:gap-1">
      <button
        type="button"
        className={arrow}
        aria-label={t('trips.previousPage')}
        disabled={page === 1}
        onClick={() => onChange(page - 1)}
      >
        <ChevronLeft size={18} aria-hidden="true" />
      </button>
      {pageNumbers(page, pageCount).map((number, index) => (number === null ? (
        <span
          key={index === 1 ? 'before' : 'after'}
          className="grid size-8 place-items-center text-ink-soft sm:size-10"
          aria-hidden="true"
        >
          …
        </span>
      ) : (
        <button
          key={number}
          type="button"
          className={`size-8 rounded-full text-sm font-semibold tabular-nums sm:size-10 sm:text-base ${number === page ? 'bg-ink text-white' : 'hover:bg-brand-pale'}`}
          aria-label={t('trips.page', { number })}
          aria-current={number === page ? 'page' : undefined}
          onClick={() => onChange(number)}
        >
          {number}
        </button>
      )))}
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
