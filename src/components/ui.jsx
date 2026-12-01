import { useId } from 'react';
import { Link } from 'react-router';
import { config } from '../config.js';
import { formatMoney, plural } from '../domain/booking.js';
import { formatShortDay, formatTime, localDate } from '../domain/time.js';

export function Field({ label, error, hint, as: Control = 'input', className = '', ...props }) {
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
        <p id={`${id}-error`} className="mt-1.5 text-sm font-medium text-alert">{error}</p>
      )}
    </div>
  );
}

export function Alert({ title, children }) {
  return (
    <div role="alert" className="rounded-xl border border-alert/40 bg-alert-pale p-4">
      <p className="font-semibold">{title}</p>
      {children && <div className="mt-1">{children}</div>}
    </div>
  );
}

/** Review-only controls, kept visually separate from the product. */
export function PreviewTool({ children }) {
  if (!config.preview) return null;
  return (
    <div className="rounded-xl border border-dashed border-control p-4 text-sm">
      <p className="font-semibold">Preview only</p>
      {children}
    </div>
  );
}

export const Loading = ({ children = 'Loading' }) => (
  <p role="status" className="py-10 text-lg text-ink-soft">{children}…</p>
);

/** Shown when a page cannot load its data. Retrying will not help if the item does not exist. */
export function LoadError({ error, onRetry, heading, title = 'This page did not load' }) {
  const isMissing = error.code === 'NOT_FOUND';
  return (
    <div className="max-w-xl py-6">
      {heading && <h1 className="mb-5 text-2xl">{heading}</h1>}
      <Alert title={isMissing ? error.message : title}>
        {!isMissing && <p>Check your connection, then try again.</p>}
      </Alert>
      <div className="mt-4">
        {isMissing
          ? <Link to="/" className="button">Search for a trip</Link>
          : <button type="button" className="button" onClick={onRetry}>Try again</button>}
      </div>
    </div>
  );
}

export function TripTimes({ trip, className = '' }) {
  const nextDay = localDate(trip.departure) !== localDate(trip.arrival);
  return (
    <dl className={`flex gap-8 ${className}`}>
      {[['Leaves', trip.departure, trip.from], ['Arrives', trip.arrival, trip.to]].map(
        ([label, time, place]) => (
          <div key={label}>
            <dt className="text-sm text-ink-soft">{label} {place.name}</dt>
            <dd>
              <span className="block text-xl font-semibold tracking-tight tabular-nums">{formatTime(time)}</span>
              <span className={`text-sm ${nextDay && label === 'Arrives' ? 'font-semibold' : 'text-ink-soft'}`}>
                {formatShortDay(time)}
                {nextDay && label === 'Arrives' && ', next day'}
              </span>
            </dd>
          </div>
        ),
      )}
    </dl>
  );
}

export function PriceSummary({ seatCount, subtotal, fee, total }) {
  return (
    <dl className="grid grid-cols-[1fr_auto] gap-y-2 tabular-nums">
      <dt>{plural(seatCount, 'seat')}</dt>
      <dd className="text-right">{formatMoney(subtotal)}</dd>
      {fee > 0 && (
        <>
          <dt>Service fee</dt>
          <dd className="text-right">{formatMoney(fee)}</dd>
        </>
      )}
      <dt className="mt-1 border-t border-line pt-3 text-lg font-semibold">Total</dt>
      <dd className="mt-1 border-t border-line pt-3 text-right text-lg font-semibold">
        {formatMoney(total)}
      </dd>
    </dl>
  );
}

const statuses = {
  reserved: ['Payment due', 'bg-accent'],
  paid: ['Paid', 'bg-brand-deep text-white'],
  cancelled: ['Cancelled', 'bg-steel'],
  expired: ['Expired', 'bg-steel'],
  draft: ['Not reserved yet', 'bg-steel'],
};

export function StatusTag({ status }) {
  const [label, style] = statuses[status];
  return (
    <span className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-semibold ${style}`}>
      <span className="size-2 rounded-full bg-current" aria-hidden="true" />
      {label}
    </span>
  );
}
