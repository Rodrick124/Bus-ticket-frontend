// An operator draws a bus's seats: how many rows, how many seats on each side of the aisle, and
// whether the back row has a seat in the aisle. Clicking a seat puts it out of use, for example
// when it is broken. Passengers then see the same plan when they choose seats.
import {
  useEffect, useId, useRef, useState,
} from 'react';
import { toast } from 'sonner';
import { api } from '../api/index.js';
import {
  buildSeats, customLayout, LAYOUT_LIMITS, layoutErrors, layouts, sellableCount,
} from '../domain/layouts.ts';
import { useAction } from '../hooks.js';
import { useI18n } from '../state/language.tsx';
import type { Layout } from '../types/domain.ts';
import { BusPlan, seatPlace } from './BusPlan.jsx';
import { ErrorAlert, Field } from './ui.jsx';

interface Bus {
  id: string;
  plate: string;
  travelClass: string;
  layout?: Layout;
}

interface Draft {
  rows: string;
  driverSide: string;
  doorSide: string;
  backBench: boolean;
  blocked: string[];
}

const draftOf = (layout: Layout): Draft => ({
  rows: String(layout.rows),
  driverSide: String(layout.driverSide),
  doorSide: String(layout.doorSide),
  backBench: layout.backBench ?? !layout.count,
  blocked: layout.blocked ?? [],
});

export function SeatLayoutEditor({
  bus, onSaved, onClose,
}: {
  bus: Bus;
  onSaved: () => void;
  onClose: () => void;
}) {
  const { t, formatList } = useI18n();
  const helpId = useId();
  const standard = layouts[bus.travelClass]!;
  const [draft, setDraft] = useState<Draft>(() => draftOf(bus.layout ?? standard));
  const numbers = {
    rows: Number(draft.rows), driverSide: Number(draft.driverSide), doorSide: Number(draft.doorSide),
  };
  const errors = layoutErrors(numbers);
  const valid = !Object.values(errors).some(Boolean);
  // While a number is being typed, the last plan that made sense stays on screen.
  const lastGood = useRef<Layout | null>(null);
  const next = valid
    ? customLayout({ ...numbers, backBench: draft.backBench, blocked: draft.blocked })
    : lastGood.current ?? standard;
  useEffect(() => {
    if (valid) lastGood.current = next;
  });
  const seats = buildSeats(next);
  const blocked = new Set(next.blocked);

  const saving = useAction(async () => {
    await api.saveBusLayout!(bus.id, { ...numbers, backBench: draft.backBench, blocked: next.blocked });
    toast.success(t('layoutEditor.saved', { plate: bus.plate }));
    onSaved();
    onClose();
  });
  const resetting = useAction(async () => {
    await api.resetBusLayout!(bus.id);
    toast.success(t('layoutEditor.resetDone', { plate: bus.plate }));
    onSaved();
    onClose();
  });
  const error = saving.error ?? resetting.error;
  // The demo names the bookings in the way. INTEGRATION PLACEHOLDER: the backend does not yet.
  const affected = ((error as { details?: { references?: string[] } } | null)?.details?.references) ?? [];

  const number = (name: 'rows' | 'driverSide' | 'doorSide', [min, max]: readonly [number, number]) => ({
    type: 'number',
    inputMode: 'numeric',
    min,
    max,
    value: draft[name],
    error: errors[name] || undefined,
    onChange: (event: { target: { value: string } }) => setDraft({ ...draft, [name]: event.target.value }),
  });

  function toggle(id: string) {
    setDraft({
      ...draft,
      blocked: blocked.has(id) ? [...blocked].filter((seat) => seat !== id) : [...blocked, id],
    });
  }

  return (
    <section className="card min-w-0 overflow-hidden" aria-labelledby="layout-title">
      <div className="border-b border-line px-5 py-4">
        <h2 id="layout-title" className="text-lg">{t('layoutEditor.title', { plate: bus.plate })}</h2>
        <p className="mt-1 text-sm text-ink-soft">{t('layoutEditor.intro')}</p>
      </div>
      <div className="grid gap-6 p-5 lg:grid-cols-[minmax(0,18rem)_minmax(0,1fr)]">
        <form
          noValidate
          className="grid content-start gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (valid) saving.run();
          }}
        >
          <Field label={t('layoutEditor.rows')} {...number('rows', LAYOUT_LIMITS.rows)} />
          <Field label={t('layoutEditor.driverSide')} {...number('driverSide', LAYOUT_LIMITS.side)} />
          <Field label={t('layoutEditor.doorSide')} {...number('doorSide', LAYOUT_LIMITS.side)} />
          <label className="flex min-h-11 items-center gap-2 font-medium">
            <input
              type="checkbox"
              className="size-5"
              checked={draft.backBench}
              onChange={(event) => setDraft({ ...draft, backBench: event.target.checked })}
            />
            {t('layoutEditor.backBench')}
          </label>
          <p role="status" className="font-semibold">
            {t('layoutEditor.summary', { count: sellableCount(next) })}
            {blocked.size > 0 && ` ${t('layoutEditor.outOfUse', { count: blocked.size })}`}
          </p>
          {error && <ErrorAlert error={error} title={t('agency.changeFailed')} />}
          {affected.length > 0 && (
            <p className="text-sm">{t('layoutEditor.affected', { list: formatList(affected) })}</p>
          )}
          <div className="flex flex-wrap gap-3">
            <button type="submit" className="button" disabled={!valid || saving.busy || resetting.busy}>
              {t('agency.save')}
            </button>
            {bus.layout && (
              <button
                type="button"
                className="button button-quiet"
                disabled={saving.busy || resetting.busy}
                onClick={() => resetting.run()}
              >
                {t('layoutEditor.reset', { class: t(`tripClass.${bus.travelClass}`) })}
              </button>
            )}
            <button type="button" className="button button-quiet" onClick={onClose}>{t('agency.close')}</button>
          </div>
        </form>
        <div className="min-w-0 overflow-x-auto">
          <p id={helpId} className="mb-3 text-sm text-ink-soft">{t('layoutEditor.help')}</p>
          <BusPlan
            layout={next}
            facing="up"
            role="group"
            aria-label={t('layoutEditor.plan')}
            aria-describedby={helpId}
          >
            {seats.map((seat) => {
              const off = blocked.has(seat.id);
              return (
                <button
                  key={seat.id}
                  type="button"
                  className="seat"
                  data-status={off ? 'unavailable' : 'free'}
                  style={seatPlace(seat, next, 'up')}
                  aria-pressed={off}
                  aria-label={t('layoutEditor.seat', { id: seat.id, row: seat.row })}
                  onClick={() => toggle(seat.id)}
                >
                  <span aria-hidden="true">{off ? '×' : seat.id}</span>
                </button>
              );
            })}
          </BusPlan>
        </div>
      </div>
    </section>
  );
}
