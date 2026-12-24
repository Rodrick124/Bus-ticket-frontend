import type {
  Layout, SeatPlace, SeatPosition, Trip,
} from '../types/domain.ts';

// Track 1 is on the driver's side. Tracks run across the bus, with one for the aisle.
// The back row has a seat in the aisle track too.
export const layouts: Record<string, Layout> = {
  classic: { id: 'classic', driverSide: 2, doorSide: 3, rows: 13 },
  vip: { id: 'vip', driverSide: 2, doorSide: 1, rows: 11 },
};

export const trackCount = (layout: Layout) =>
  layout.tracks ?? layout.driverSide + 1 + layout.doorSide;

// A layout with a `count` has that many seats and no seat in the aisle, for buses from the API.
export const layoutFor = (trip: Pick<Trip, 'layout' | 'layoutId'>): Layout | undefined =>
  trip.layout ?? (trip.layoutId === undefined ? undefined : layouts[trip.layoutId]);

const hasBench = (layout: Layout) => layout.backBench ?? !layout.count;

function positionOf(layout: Layout, row: number, track: number): SeatPosition {
  if (track === 1 || track === trackCount(layout)) return 'window';
  const besideAisle = Math.abs(track - (layout.driverSide + 1)) === 1;
  return besideAisle && (!hasBench(layout) || row !== layout.rows) ? 'aisle' : 'middle';
}

export function buildSeats(layout: Layout): SeatPlace[] {
  if (layout.places) return layout.places;
  const seats: SeatPlace[] = [];
  for (let row = 1; row <= layout.rows; row += 1) {
    for (let track = 1; track <= trackCount(layout); track += 1) {
      const isAisle = track === layout.driverSide + 1;
      if (isAisle && (!hasBench(layout) || row !== layout.rows)) continue;
      if (seats.length === layout.count) return seats;
      seats.push({
        id: String(seats.length + 1), row, track, position: positionOf(layout, row, track),
      });
    }
  }
  return seats;
}

/** Seat numbers in the order people count them: 2 before 10, and A2 before B1. */
export const bySeatNumber = (a: string, b: string) =>
  a.localeCompare(b, 'en', { numeric: true });

interface GridSeat {
  number: string;
  row: number;
  column: number;
}

/** A plan from the backend, which gives the row and column of each seat. */
export function layoutFromGrid(
  { rows, columns, aisleColumns }: { rows: number; columns: number; aisleColumns: number[] },
  seats: GridSeat[],
): Layout {
  const taken = new Set(seats.map((seat) => `${seat.row}:${seat.column}`));
  const isAisle = (row: number, column: number) =>
    aisleColumns.includes(column) && !taken.has(`${row}:${column}`);
  const positionAt = ({ row, column }: GridSeat): SeatPosition => {
    if (column === 1 || column === columns) return 'window';
    return isAisle(row, column - 1) || isAisle(row, column + 1) ? 'aisle' : 'middle';
  };
  const driverSide = (aisleColumns[0] ?? columns) - 1;
  return {
    id: 'grid',
    rows,
    driverSide,
    doorSide: columns - driverSide - 1,
    tracks: columns,
    places: seats
      .map((seat) => ({
        id: seat.number, row: seat.row, track: seat.column, position: positionAt(seat),
      }))
      .sort((a, b) => a.row - b.row || a.track - b.track),
  };
}

/** What operators can choose in the seat plan editor. The backend allows bigger buses. */
export const LAYOUT_LIMITS = {
  rows: [4, 20], side: [1, 3],
} as const;

const within = (value: number, [min, max]: readonly [number, number]) =>
  Number.isInteger(value) && value >= min && value <= max;

/** A field name and validation code for each part of a seat plan that is not allowed. */
export function layoutErrors(layout: Pick<Layout, 'rows' | 'driverSide' | 'doorSide'>) {
  return {
    rows: within(layout.rows, LAYOUT_LIMITS.rows) ? '' : 'layoutRows',
    driverSide: within(layout.driverSide, LAYOUT_LIMITS.side) ? '' : 'layoutSide',
    doorSide: within(layout.doorSide, LAYOUT_LIMITS.side) ? '' : 'layoutSide',
  };
}

/**
 * An operator's own seat plan. Out-of-use seats that no longer exist are dropped, because seats
 * are numbered again when the plan changes.
 */
export function customLayout({
  rows, driverSide, doorSide, backBench, blocked = [],
}: Pick<Layout, 'rows' | 'driverSide' | 'doorSide'> & { backBench: boolean; blocked?: string[] }): Layout {
  const layout: Layout = {
    id: 'custom', rows, driverSide, doorSide, backBench,
  };
  const ids = new Set(buildSeats(layout).map((seat) => seat.id));
  return { ...layout, blocked: [...new Set(blocked)].filter((id) => ids.has(id)).sort((a, b) => Number(a) - Number(b)) };
}

/** Seats that can be sold. */
export const sellableCount = (layout: Layout) =>
  buildSeats(layout).length - (layout.blocked?.length ?? 0);

/**
 * The nearest seat in a direction across the plan, used for arrow keys.
 * rowStep -1 is towards the front. trackStep 1 is towards the door side.
 */
export function neighbour<T extends SeatPlace>(
  seats: T[],
  from: SeatPlace,
  rowStep: number,
  trackStep: number,
): T | undefined {
  const distance = (seat: SeatPlace) =>
    Math.abs(seat.row - from.row) * 100 + Math.abs(seat.track - from.track);
  return seats
    .filter((seat) => (rowStep
      ? (seat.row - from.row) * rowStep > 0
      : seat.row === from.row && (seat.track - from.track) * trackStep > 0))
    .sort((a, b) => distance(a) - distance(b))[0];
}
