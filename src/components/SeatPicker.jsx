import { useRef, useState } from 'react';
import { layouts, neighbour } from '../domain/layouts.js';
import { useMediaQuery } from '../hooks.js';
import { BusPlan, seatPlace } from './BusPlan.jsx';

const statusText = {
  free: 'available',
  taken: 'taken',
  agency: 'sold only by the agency',
  yours: 'your seat',
};

// [rowStep, trackStep] for each arrow key, matching what the traveler sees.
const arrowSteps = {
  up: { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] },
  right: { ArrowRight: [-1, 0], ArrowLeft: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] },
};

function SeatMark({ status, id }) {
  if (status === 'taken') return <span aria-hidden="true">×</span>;
  return <span aria-hidden="true">{id}</span>;
}

export function SeatPicker({ trip, selected, onToggle }) {
  const layout = layouts[trip.layoutId];
  const facing = useMediaQuery('(min-width: 64rem)') ? 'right' : 'up';
  const [activeId, setActiveId] = useState(
    () => selected[0] ?? trip.seats.find((seat) => seat.status === 'free')?.id ?? '1',
  );
  const seatsRef = useRef(null);

  function handleKeyDown(event) {
    const step = arrowSteps[facing][event.key];
    if (!step) return;
    event.preventDefault();
    const current = trip.seats.find((seat) => seat.id === activeId);
    const next = neighbour(trip.seats, current, ...step);
    if (!next) return;
    setActiveId(next.id);
    seatsRef.current.querySelector(`[data-seat="${next.id}"]`).focus();
  }

  return (
    <div>
      <p id="seat-help" className="mb-4 text-sm text-ink-soft pointer-coarse:sr-only">
        Using a keyboard? Move between seats with the arrow keys, then press Space to choose one.
      </p>
      <BusPlan
        layout={layout}
        facing={facing}
        seatsRef={seatsRef}
        role="group"
        aria-label="Seats, numbered from the front of the bus"
        aria-describedby="seat-help"
        onKeyDown={handleKeyDown}
      >
        {trip.seats.map((seat) => {
          const isSelected = selected.includes(seat.id);
          const status = isSelected && seat.status === 'free' ? 'yours' : seat.status;
          const isUnavailable = seat.status !== 'free';
          return (
            <button
              key={seat.id}
              type="button"
              className="seat"
              data-seat={seat.id}
              data-status={status}
              style={seatPlace(seat, layout, facing)}
              aria-label={`Seat ${seat.id}, row ${seat.row}, ${seat.position}, ${statusText[status]}`}
              aria-pressed={isUnavailable ? undefined : isSelected}
              aria-disabled={isUnavailable || undefined}
              tabIndex={seat.id === activeId ? 0 : -1}
              onFocus={() => setActiveId(seat.id)}
              onClick={() => { if (!isUnavailable) onToggle(seat.id); }}
            >
              <SeatMark status={status} id={seat.id} />
            </button>
          );
        })}
      </BusPlan>
    </div>
  );
}

export function SeatLegend() {
  const items = [
    ['free', '8', 'Available'],
    ['yours', '8', 'Your seat'],
    ['taken', '×', 'Taken'],
    ['agency', '8', 'Sold only by the agency'],
  ];
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-2 text-sm xl:flex-col xl:gap-y-3">
      {items.map(([status, mark, label]) => (
        <li key={status} className="flex items-center gap-2">
          <span
            className="seat"
            data-status={status}
            style={{ '--seat': '1.75rem' }}
            aria-hidden="true"
          >
            {mark}
          </span>
          {label}
        </li>
      ))}
    </ul>
  );
}
