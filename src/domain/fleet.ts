// Rules for schedules, buses and drivers. A day is 0 (Sunday) to 6, in Cameroon.

const DAY = 24 * 60;
const WEEK = 7 * DAY;

export const weekdayOf = (date) => new Date(`${date}T12:00:00Z`).getUTCDay();

/** `since` is the first date a schedule runs, and `until` the first date it no longer does. */
export const runsOn = (schedule, date) =>
  date >= schedule.since && (!schedule.until || date < schedule.until)
  && schedule.days.includes(weekdayOf(date));

const starts = ({ days, time }) => {
  const [hours, minutes] = time.split(':').map(Number);
  return days.map((day) => day * DAY + hours * 60 + minutes);
};

/** Whether two schedules would ever need the same bus or driver at the same moment. */
export function weeklyClash(a, b) {
  const end = '9999';
  if ((a.since ?? '') >= (b.until || end) || (b.since ?? '') >= (a.until || end)) return false;
  return starts(a).some((first) => starts(b).some((second) =>
    (second - first + WEEK) % WEEK < a.durationMinutes
    || (first - second + WEEK) % WEEK < b.durationMinutes));
}

export const tripsClash = (a, b) => a.departure < b.arrival && b.departure < a.arrival;
