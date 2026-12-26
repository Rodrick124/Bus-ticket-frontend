// Between the seat plan editor and the backend's grid of rows and columns.
import type {
  BusSeatLayout, SeatClass, SeatGrid, SeatLayoutOptions,
} from '../types/api.ts';
import type { SeatPlan } from '../types/operations.ts';
import { buildSeats, customLayout, LAYOUT_LIMITS } from './layouts.ts';

const range = (from: number, to: number) =>
  Array.from({ length: Math.max(0, to - from + 1) }, (_, index) => from + index);

/**
 * A copy of the backend's standard buses (src/modules/buses/seatModels.ts): 2 seats on the driver's
 * side of the aisle and 3 on the door side, in every row. Keep the two in step.
 */
export const SEAT_MODELS = [
  { id: '30_seater', rows: 6, seats: 30 },
  { id: '70_seater', rows: 14, seats: 70 },
  { id: '80_seater', rows: 16, seats: 80 },
] as const;
export const MODEL_SIDES = { driverSide: 2, doorSide: 3, backBench: false } as const;

/** The standard bus that a plan is, or ''. */
export const modelOf = (
  { rows, driverSide, doorSide, backBench }: Pick<SeatPlan, 'rows' | 'driverSide' | 'doorSide' | 'backBench'>,
) => (driverSide === MODEL_SIDES.driverSide && doorSide === MODEL_SIDES.doorSide && !backBench
  && SEAT_MODELS.find((model) => model.rows === rows)?.id) || '';

/** The usual plan of a new bus, which the operator then changes. */
export const startingPlan = (type: string): SeatPlan => ({
  rows: type === 'standard' ? 13 : 11,
  driverSide: 2,
  doorSide: type === 'standard' ? 3 : 1,
  backBench: true,
  blocked: [],
  vipRows: 0,
  premiumRows: 0,
});

export const classOfRow = (plan: Pick<SeatPlan, 'vipRows' | 'premiumRows'>, row: number): SeatClass => {
  if (row <= plan.vipRows) return 'vip';
  return row <= plan.vipRows + plan.premiumRows ? 'premium' : 'standard';
};

export function planToGrid(plan: SeatPlan): SeatGrid & SeatLayoutOptions {
  const layout = customLayout(plan);
  const { vipRows, premiumRows, rows } = plan;
  return {
    capacity: buildSeats(layout).length,
    rows,
    columns: plan.driverSide + 1 + plan.doorSide,
    aisleColumns: [plan.driverSide + 1],
    aisleSeatRows: plan.backBench ? [rows] : [],
    numbering: 'sequential',
    unavailableSeats: layout.blocked ?? [],
    seatClasses: [
      { class: 'vip' as const, rows: range(1, vipRows) },
      { class: 'premium' as const, rows: range(vipRows + 1, vipRows + premiumRows) },
    ].filter((group) => group.rows.length > 0),
  };
}

/**
 * The plan the editor can show, or null for a layout made elsewhere that it can't: several aisles,
 * gaps, seats numbered in another way, or classes that don't follow the rows.
 */
export function planFromGrid(layout: BusSeatLayout): SeatPlan | null {
  const { rows, columns, aisleColumns, seats } = layout;
  if (aisleColumns.length !== 1) return null;
  const driverSide = aisleColumns[0]! - 1;
  const count = (seatClass: SeatClass) => new Set(
    seats.filter((seat) => seat.class === seatClass).map((seat) => seat.row),
  ).size;
  const plan: SeatPlan = {
    rows,
    driverSide,
    doorSide: columns - driverSide - 1,
    backBench: seats.some((seat) => seat.row === rows && seat.column === driverSide + 1),
    blocked: seats.filter((seat) => !seat.available).map((seat) => seat.number),
    vipRows: count('vip'),
    premiumRows: count('premium'),
  };
  const [fewest, most] = LAYOUT_LIMITS.side;
  const [fewestRows, mostRows] = LAYOUT_LIMITS.rows;
  if ([plan.driverSide, plan.doorSide].some((side) => side < fewest || side > most)
    || rows < fewestRows || rows > mostRows) return null;
  const expected = new Map(buildSeats(customLayout(plan)).map((seat) => [seat.id, seat]));
  const isSame = seats.length === expected.size && seats.every((seat) => {
    const place = expected.get(seat.number);
    return place?.row === seat.row && place.track === seat.column
      && classOfRow(plan, seat.row) === seat.class;
  });
  return isSame ? plan : null;
}
