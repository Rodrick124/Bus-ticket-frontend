// Track 1 is on the driver's side. Tracks run across the bus, with one for the aisle.
// The back row has a seat in the aisle track too.
export const layouts = {
  classic: { id: 'classic', driverSide: 2, doorSide: 3, rows: 13 },
  vip: { id: 'vip', driverSide: 2, doorSide: 1, rows: 11 },
};

export const trackCount = (layout) => layout.driverSide + 1 + layout.doorSide;

function positionOf(layout, row, track) {
  if (track === 1 || track === trackCount(layout)) return 'window';
  const besideAisle = Math.abs(track - (layout.driverSide + 1)) === 1;
  return besideAisle && row !== layout.rows ? 'aisle' : 'middle';
}

export function buildSeats(layout) {
  const seats = [];
  for (let row = 1; row <= layout.rows; row += 1) {
    for (let track = 1; track <= trackCount(layout); track += 1) {
      const isAisle = track === layout.driverSide + 1;
      if (isAisle && row !== layout.rows) continue;
      seats.push({
        id: String(seats.length + 1), row, track, position: positionOf(layout, row, track),
      });
    }
  }
  return seats;
}

/** For example, "3 (aisle) and 10 (window)". Each number stays on the same line as its position. */
export function describeSeats(layout, ids) {
  const positions = new Map(buildSeats(layout).map((seat) => [seat.id, seat.position]));
  return new Intl.ListFormat('en-GB').format(ids.map((id) => `${id} (${positions.get(id)})`));
}

/**
 * The nearest seat in a direction across the plan, used for arrow keys.
 * rowStep -1 is towards the front. trackStep 1 is towards the door side.
 */
export function neighbour(seats, from, rowStep, trackStep) {
  const distance = (seat) =>
    Math.abs(seat.row - from.row) * 100 + Math.abs(seat.track - from.track);
  return seats
    .filter((seat) => (rowStep
      ? (seat.row - from.row) * rowStep > 0
      : seat.row === from.row && (seat.track - from.track) * trackStep > 0))
    .sort((a, b) => distance(a) - distance(b))[0];
}
