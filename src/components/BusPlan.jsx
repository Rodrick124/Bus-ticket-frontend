import { trackCount } from '../domain/layouts.ts';
import { useI18n } from '../state/language.tsx';

/** Where a seat goes in the grid, depending on which way the bus faces. */
export function seatPlace(seat, layout, facing) {
  return facing === 'right'
    ? { gridColumn: layout.rows + 1 - seat.row, gridRow: seat.track }
    : { gridColumn: seat.track, gridRow: seat.row };
}

/**
 * @param {{ layout: import('../types/domain.ts').Layout, facing: 'up' | 'right', labels?: boolean,
 *   children?: import('react').ReactNode, seatsRef?: import('react').Ref<HTMLDivElement>,
 *   [prop: string]: unknown }} props
 */
export function BusPlan({ layout, facing, labels = true, children, seatsRef, ...seatsProps }) {
  const { t } = useI18n();
  return (
    <div
      className="bus"
      data-facing={facing}
      style={{ '--rows': layout.rows, '--tracks': trackCount(layout) }}
    >
      <div className="bus-cab" aria-hidden="true">
        <span className="bus-post">
          <span className="bus-wheel" />
          {labels && t('seats.driver')}
        </span>
        {labels && <span>{t('seats.door')}</span>}
      </div>
      <div className="bus-seats" ref={seatsRef} {...seatsProps}>{children}</div>
    </div>
  );
}

const miniColors = { free: 'var(--color-brand)', yours: 'var(--color-accent)' };

/** A small plan that shows where the free or chosen seats are. Nearby text gives the details. */
export function MiniBus({ layout, seats, className = '' }) {
  const step = 10;
  const tracks = trackCount(layout);
  const width = layout.rows * step + 24;
  const height = tracks * step + 6;
  return (
    <svg
      className={className}
      viewBox={`0 0 ${width} ${height}`}
      width={width}
      height={height}
      preserveAspectRatio="xMinYMid meet"
      aria-hidden="true"
    >
      <path
        d={`M4 1H${width - 14}Q${width - 1} 1 ${width - 1} 14V${height - 14}Q${width - 1} ${height - 1} ${width - 14} ${height - 1}H4Q1 ${height - 1} 1 ${height - 4}V4Q1 1 4 1Z`}
        fill="white"
        stroke="var(--color-control)"
        strokeWidth="1"
      />
      <circle
        cx={width - 11}
        cy="13"
        r="3.5"
        fill="none"
        stroke="var(--color-control)"
        strokeWidth="1"
      />
      {seats.map((seat) => (
        <rect
          key={seat.id}
          x={(layout.rows - seat.row) * step + 5}
          y={(seat.track - 1) * step + 4}
          width="8"
          height="8"
          rx="2"
          fill={miniColors[seat.status] ?? 'var(--color-steel)'}
          stroke={seat.status === 'yours' ? 'var(--color-ink)' : 'none'}
          strokeWidth="1"
        />
      ))}
    </svg>
  );
}
