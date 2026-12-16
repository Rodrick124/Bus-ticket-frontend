// Rules for schedules, buses and drivers. A day is 0 (Sunday) to 6, in Cameroon.
import type { IsoTime, LocalDate } from '../types/domain.ts';

const DAY = 24 * 60;
const WEEK = 7 * DAY;

export interface WeeklySchedule {
  /** Days of the week, 0 (Sunday) to 6. */
  days: number[];
  /** Departure time, HH:MM. */
  time: string;
  durationMinutes: number;
  /** The first date it runs, or '' for always. */
  since?: LocalDate;
  /** The first date it no longer runs, or '' for never. */
  until?: LocalDate;
}

export const weekdayOf = (date: LocalDate) => new Date(`${date}T12:00:00Z`).getUTCDay();

/** `since` is the first date a schedule runs, and `until` the first date it no longer does. */
export const runsOn = (schedule: WeeklySchedule, date: LocalDate) =>
  date >= (schedule.since ?? '') && (!schedule.until || date < schedule.until)
  && schedule.days.includes(weekdayOf(date));

const starts = ({ days, time }: WeeklySchedule) => {
  const [hours = 0, minutes = 0] = time.split(':').map(Number);
  return days.map((day) => day * DAY + hours * 60 + minutes);
};

/** Whether two schedules would ever need the same bus or driver at the same moment. */
export function weeklyClash(a: WeeklySchedule, b: WeeklySchedule) {
  const end = '9999';
  if ((a.since ?? '') >= (b.until || end) || (b.since ?? '') >= (a.until || end)) return false;
  return starts(a).some((first) => starts(b).some((second) =>
    (second - first + WEEK) % WEEK < a.durationMinutes
    || (first - second + WEEK) % WEEK < b.durationMinutes));
}

interface TimeSpan {
  departure: IsoTime;
  arrival: IsoTime;
}

export const tripsClash = (a: TimeSpan, b: TimeSpan) =>
  a.departure < b.arrival && b.departure < a.arrival;
