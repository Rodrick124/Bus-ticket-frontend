// Track 1 is on the driver's side. Tracks run across the bus, with one for the aisle.
// The back row has a seat in the aisle track too.
export const layouts = {
  classic: { id: 'classic', driverSide: 2, doorSide: 3, rows: 13 },
  vip: { id: 'vip', driverSide: 2, doorSide: 1, rows: 11 },
};

export const trackCount = (layout) => layout.driverSide + 1 + layout.doorSide;

// A layout with a `count` has that many seats and no seat in the aisle, for buses from the API.
export const layoutFor = (trip) => trip.layout ?? layouts[trip.layoutId];

function positionOf(layout, row, track) {
  if (track === 1 || track === trackCount(layout)) return 'window';
  const besideAisle = Math.abs(track - (layout.driverSide + 1)) === 1;
  return besideAisle && (layout.count || row !== layout.rows) ? 'aisle' : 'middle';
}

export function buildSeats(layout) {
  const seats = [];
  for (let row = 1; row <= layout.rows; row += 1) {
    for (let track = 1; track <= trackCount(layout); track += 1) {
      const isAisle = track === layout.driverSide + 1;
      if (isAisle && (layout.count || row !== layout.rows)) continue;
      if (seats.length === layout.count) return seats;
      seats.push({
        id: String(seats.length + 1), row, track, position: positionOf(layout, row, track),
      });
    }
  }
  return seats;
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
