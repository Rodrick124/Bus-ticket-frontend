import { addDays as addCalendarDays } from 'date-fns';
import { config } from '../config.ts';
import type { IsoTime, LocalDate } from '../types/domain.ts';

const timeZone = config.timeZone;
const HOUR = 3_600_000;

// Times and durations look the same in both languages. Dates are formatted in i18n/translate.js.
const timeFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
const isoFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
});

type TimeInput = Date | string | number;

/** Hours can be fractions, such as 0.5 for 30 minutes. */
export const addHours = (value: TimeInput, hours: number): IsoTime =>
  new Date(new Date(value).getTime() + hours * HOUR).toISOString();

export const formatTime = (iso: TimeInput) => timeFormat.format(new Date(iso));

/** The calendar date in Cameroon, as YYYY-MM-DD. */
export const localDate = (value: TimeInput = new Date()): LocalDate =>
  isoFormat.format(new Date(value));

/** Cameroon is UTC+1 all year, with no daylight saving time. */
export const toUtc = (date: LocalDate, time = '12:00'): IsoTime =>
  new Date(`${date}T${time}:00+01:00`).toISOString();

export function isValidDate(date: string | null | undefined): date is LocalDate {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? '')) return false;
  const parsed = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(date!);
}

/** Calendar arithmetic on a date, in UTC so the time zone of the computer does not matter. */
export const addDays = (date: LocalDate, days: number): LocalDate =>
  addCalendarDays(new Date(`${date}T00:00:00Z`), days).toISOString().slice(0, 10);

export function formatDuration(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours && `${hours} h`, rest && `${rest} min`].filter(Boolean).join(' ');
}
