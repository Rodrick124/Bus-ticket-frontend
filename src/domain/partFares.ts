// Prices for part of a route, such as Douala to Edéa on the way to Yaoundé.
import {
  SEAT_CLASSES, type FareForm, type OperatorRoute, type PartFare, type PartFareForm, type RoutePoint,
  type SeatClass,
} from '../types/operations.ts';

export const pairKey = ({ from, to }: { from: string; to: string }) => `${from}>${to}`;

/** The parts passengers can book, in the order of travel. The whole route has its price already. */
export function bookableParts(points: RoutePoint[]) {
  const whole = pairKey({ from: points[0]?.city ?? '', to: points.at(-1)?.city ?? '' });
  const parts = new Map<string, { from: string; to: string }>();
  points.forEach((start, index) => {
    if (!start.boarding) return;
    for (const end of points.slice(index + 1)) {
      const part = { from: start.city, to: end.city };
      if (end.dropping && end.city !== start.city && pairKey(part) !== whole) {
        parts.set(pairKey(part), part);
      }
    }
  });
  return [...parts.values()];
}

const fareForm = (fares: PartFare['fares']) => Object.fromEntries(
  SEAT_CLASSES.map((id) => [id, String(fares[id] ?? '')]),
) as FareForm;

export const partForms = (parts: PartFare[]): PartFareForm[] =>
  parts.map(({ from, to, fares }) => ({ from, to, fares: fareForm(fares) }));

/** Without the prices left from another bus's classes. */
export const withClasses = (fares: FareForm, classes: readonly SeatClass[]) => Object.fromEntries(
  SEAT_CLASSES.map((id) => [id, classes.includes(id) ? fares[id] : '']),
) as FareForm;

export const routePoints = (route: Pick<OperatorRoute, 'origin' | 'destination' | 'stops'>): RoutePoint[] => [
  { city: route.origin.city, boarding: true, dropping: false },
  ...route.stops.map(({ city, boarding, dropping }) => ({ city, boarding, dropping })),
  { city: route.destination.city, boarding: false, dropping: true },
];
