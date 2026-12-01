import { Moon, Sun, Sunrise, Sunset } from 'lucide-react';
import { useId } from 'react';
import { dayParts } from '../domain/search.js';
import { useI18n } from '../state/language.jsx';

const PRICE_STEP = 500;
const dayPartIcons = { morning: Sunrise, afternoon: Sun, evening: Sunset, night: Moon };

const toggled = (list, value) =>
  (list.includes(value) ? list.filter((item) => item !== value) : [...list, value]);

function Group({ title, children }) {
  return (
    <fieldset>
      <legend className="mb-3 text-sm font-medium text-ink-soft">{title}</legend>
      {children}
    </fieldset>
  );
}

function Checkboxes({ options, selected, onChange }) {
  return (
    <div className="grid gap-1">
      {options.map(({ id, name }) => (
        <label key={id} className="flex min-h-9 cursor-pointer items-center gap-3">
          <input
            type="checkbox"
            className="size-5"
            checked={selected.includes(id)}
            onChange={() => onChange(toggled(selected, id))}
          />
          {name}
        </label>
      ))}
    </div>
  );
}

function PriceFilter({ trips, value, onChange }) {
  const { t, formatMoney } = useI18n();
  const id = useId();
  const prices = trips.map((trip) => trip.seatPrice);
  // Start at a price that always includes the cheapest trip.
  const min = Math.ceil(Math.min(...prices) / PRICE_STEP) * PRICE_STEP;
  const max = Math.ceil(Math.max(...prices) / PRICE_STEP) * PRICE_STEP;
  if (max <= min) return null;

  const current = Math.min(Math.max(Number(value) || max, min), max);
  return (
    <div>
      <div className="mb-3 flex items-baseline justify-between gap-3 text-sm">
        <label htmlFor={id} className="font-medium text-ink-soft">
          {t('trips.highestPrice')}
        </label>
        <span className="font-semibold tabular-nums" aria-hidden="true">
          {formatMoney(current)}
        </span>
      </div>
      <input
        id={id}
        type="range"
        className="block w-full"
        min={min}
        max={max}
        step={PRICE_STEP}
        value={current}
        aria-valuetext={formatMoney(current)}
        onChange={(event) => {
          const next = Number(event.target.value);
          onChange(next === max ? '' : String(next));
        }}
      />
    </div>
  );
}

export function TripFilters({ trips, filters, onChange, onReset }) {
  const { t } = useI18n();
  const agencies = [...new Map(trips.map(({ agency }) => [agency.id, agency])).values()];
  const classes = [...new Set(trips.map((trip) => trip.travelClass))]
    .map((id) => ({ id, name: t(`tripClass.${id}`) }));

  return (
    <div className="grid gap-7">
      <Group title={t('trips.departureTime')}>
        <div className="grid grid-cols-2 gap-2">
          {Object.entries(dayParts).map(([id, hours]) => {
            const Icon = dayPartIcons[id];
            return (
              <button
                key={id}
                type="button"
                className="choice"
                aria-pressed={filters.dayPart.includes(id)}
                onClick={() => onChange('dayPart', toggled(filters.dayPart, id))}
              >
                <Icon size={22} strokeWidth={1.75} aria-hidden="true" />
                {t(`dayPart.${id}`)}
                <span className="text-xs font-normal text-ink-soft">{hours}</span>
              </button>
            );
          })}
        </div>
      </Group>
      <Group title={t('trip.class')}>
        <Checkboxes
          options={classes}
          selected={filters.travelClass}
          onChange={(values) => onChange('travelClass', values)}
        />
      </Group>
      <PriceFilter
        trips={trips}
        value={filters.maxPrice}
        onChange={(price) => onChange('maxPrice', price)}
      />
      <Group title={t('trip.agency')}>
        <Checkboxes
          options={agencies}
          selected={filters.agency}
          onChange={(values) => onChange('agency', values)}
        />
      </Group>
      <div className="border-t border-line pt-4 text-center">
        <button type="button" className="link min-h-9 px-3" onClick={onReset}>
          {t('trips.resetFilters')}
        </button>
      </div>
    </div>
  );
}
