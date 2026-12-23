import { useRef, useState } from 'react';
import { layoutFor, neighbour } from '../domain/layouts.ts';
import { useMediaQuery } from '../hooks.js';
import { useI18n } from '../state/language.tsx';
import { BusPlan, seatPlace } from './BusPlan.jsx';

const statusText = {
  free: 'seats.available',
  taken: 'seats.taken',
  agency: 'seats.agencyOnly',
  yours: 'seats.yours',
  held: 'seats.heldByOther',
  unavailable: 'seats.outOfUse',
};

// [rowStep, trackStep] for each arrow key, matching what the traveler sees.
const arrowSteps = {
  up: { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] },
  right: { ArrowRight: [-1, 0], ArrowLeft: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] },
};

function SeatMark({ status, id }) {
  if (status === 'taken' || status === 'unavailable') return <span aria-hidden="true">×</span>;
  return <span aria-hidden="true">{id}</span>;
}

/** `staff` choose for a customer. `current` marks the seats a booking already has. */
export function SeatPicker({
  trip, selected, onToggle, staff = false, current: held = [],
}) {
  const { t, formatMoney } = useI18n();
  const layout = layoutFor(trip);
  const facing = useMediaQuery('(min-width: 64rem)') ? 'right' : 'up';
  const [activeId, setActiveId] = useState(
    () => selected[0] ?? trip.seats.find((seat) => seat.status === 'free')?.id ?? trip.seats[0]?.id,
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
        {t('seats.keyboardHelp')}
      </p>
      <BusPlan
        layout={layout}
        facing={facing}
        seatsRef={seatsRef}
        role="group"
        aria-label={t('seats.plan')}
        aria-describedby="seat-help"
        onKeyDown={handleKeyDown}
      >
        {trip.seats.map((seat) => {
          const isSelected = selected.includes(seat.id);
          const status = isSelected && seat.status === 'free' ? 'yours' : seat.status;
          const isUnavailable = seat.status !== 'free';
          const name = t('seats.seatName', {
            id: seat.id,
            row: seat.row,
            position: t(`seatPosition.${seat.position}`),
            status: held.includes(seat.id) && status !== 'yours'
              ? t('seats.current')
              : t(staff && status === 'yours' ? 'seats.selected' : statusText[status]),
          });
          const hasPrice = trip.pricesVary && !isUnavailable;
          return (
            <button
              key={seat.id}
              type="button"
              className="seat"
              data-seat={seat.id}
              data-status={status}
              data-class={hasPrice ? seat.seatClass : undefined}
              data-current={held.includes(seat.id) || undefined}
              style={seatPlace(seat, layout, facing)}
              aria-label={hasPrice
                ? `${name}, ${t(`seatClass.${seat.seatClass}`)}, ${formatMoney(seat.price)}`
                : name}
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

/** What each kind of seat costs, when that differs on one bus. */
export function SeatPrices({ trip }) {
  const { t, formatMoney } = useI18n();
  if (!trip.pricesVary) return null;
  const prices = new Map(trip.seats
    .filter((seat) => seat.price !== undefined)
    .map((seat) => [seat.seatClass, seat.price]));
  return (
    <section aria-labelledby="seat-prices">
      <h2 id="seat-prices" className="mb-2 text-base">{t('seats.prices')}</h2>
      <ul className="grid gap-2 text-sm">
        {[...prices].sort((a, b) => a[1] - b[1]).map(([seatClass, price]) => (
          <li key={seatClass} className="flex items-center gap-2">
            <span
              className="seat"
              data-status="free"
              data-class={seatClass}
              style={{ '--seat': '1.75rem' }}
              aria-hidden="true"
            />
            {t(`seatClass.${seatClass}`)}
            <span className="ml-auto font-semibold tabular-nums">{formatMoney(price)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function SeatLegend({ staff = false, current = false }) {
  const { t } = useI18n();
  const items = [
    ['free', '8', t('seats.legendAvailable')],
    ['yours', '8', staff ? t('seats.legendSelected') : t('seats.legendYours')],
    ['taken', '×', t('seats.legendTaken')],
    ['held', '8', t('seats.legendHeld')],
    ['agency', '8', t('seats.legendAgencyOnly')],
    ...(current ? [['free', '8', t('seats.current'), true]] : []),
  ];
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-2 text-sm xl:flex-col xl:gap-y-3">
      {items.map(([status, mark, label, held]) => (
        <li key={label} className="flex items-center gap-2">
          <span
            className="seat"
            data-status={status}
            data-current={held}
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
