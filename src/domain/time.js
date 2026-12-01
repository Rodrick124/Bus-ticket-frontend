import { config } from '../config.js';

const timeZone = config.timeZone;
const HOUR = 3_600_000;

const format = (options) => new Intl.DateTimeFormat('en-GB', { timeZone, ...options });
const timeFormat = format({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const shortDayFormat = format({ weekday: 'short', day: 'numeric', month: 'short' });
const isoFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
});

export const addHours = (value, hours) =>
  new Date(new Date(value).getTime() + hours * HOUR).toISOString();
export const formatTime = (iso) => timeFormat.format(new Date(iso));
export const formatShortDay = (iso) => shortDayFormat.format(new Date(iso));
export const formatDateTime = (iso) => `${formatShortDay(iso)} at ${formatTime(iso)}`;

/** The calendar date in Cameroon, as YYYY-MM-DD. */
export const localDate = (value = new Date()) => isoFormat.format(new Date(value));

/** Cameroon is UTC+1 all year, with no daylight saving time. */
export const toUtc = (date, time = '12:00') => new Date(`${date}T${time}:00+01:00`).toISOString();

export function isValidDate(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? '')) return false;
  const parsed = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(date);
}

export function addDays(date, days) {
  const next = new Date(`${date}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + days);
  return next.toISOString().slice(0, 10);
}

export function formatDuration(minutes) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours && `${hours} h`, rest && `${rest} min`].filter(Boolean).join(' ');
}
