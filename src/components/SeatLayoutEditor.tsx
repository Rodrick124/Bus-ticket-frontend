// An operator draws a bus's seats: how many rows, how many seats on each side of the aisle, and
// whether the back row has a seat in the aisle. Clicking a seat puts it out of use, for example
// when it is broken. Passengers then see the same plan when they choose seats.
import {
  useEffect, useId, useRef, useState,
} from 'react';
import { toast } from 'sonner';
import { api } from '../api/index.js';
import { LIVE } from '../config.ts';
import {
  buildSeats, customLayout, LAYOUT_LIMITS, layoutErrors, layouts, sellableCount,
} from '../domain/layouts.ts';
import {
  classOfRow, MODEL_SIDES, modelOf, SEAT_MODELS, startingPlan,
} from '../domain/seatPlans.ts';
import { useAction } from '../hooks.js';
import { useI18n } from '../state/language.tsx';
import type { Layout } from '../types/domain.ts';
import type { SeatPlan } from '../types/operations.ts';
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
  vipRows: string;
  premiumRows: string;
}

const draftOf = (layout: Layout & Partial<SeatPlan>): Draft => ({
  rows: String(layout.rows),
  driverSide: String(layout.driverSide),
  doorSide: String(layout.doorSide),
  backBench: layout.backBench ?? !layout.count,
  blocked: layout.blocked ?? [],
  vipRows: String(layout.vipRows ?? 0),
  premiumRows: String(layout.premiumRows ?? 0),
});

const countOf = (value: string) => (/^\d{1,2}$/.test(value.trim()) ? Number(value) : NaN);

export function SeatLayoutEditor({
  bus, plan, onSavePlan, onSaved, onClose,
}: {
  bus: Bus;
  /** With the backend: the bus's plan, or null when it was drawn in a way this can't show. */
  plan?: SeatPlan | null;
  /** With the backend, which also has classes of seats. The demo saves the plan itself. */
  onSavePlan?: (plan: SeatPlan) => Promise<void>;
  onSaved: () => void;
  onClose: () => void;
}) {
  const { t, formatList } = useI18n();
  const helpId = useId();
  const standard = onSavePlan
    ? { id: 'custom', ...startingPlan(bus.travelClass) } : layouts[bus.travelClass]!;
  const [draft, setDraft] = useState<Draft>(() => draftOf(
    plan ? { id: 'custom', ...plan } : bus.layout ?? standard,
  ));
  const numbers = {
    rows: Number(draft.rows), driverSide: Number(draft.driverSide), doorSide: Number(draft.doorSide),
  };
  const front = { vipRows: countOf(draft.vipRows), premiumRows: countOf(draft.premiumRows) };
  const hasFront = front.vipRows + front.premiumRows <= numbers.rows;
  const errors = {
    ...layoutErrors(numbers),
    vipRows: Number.isNaN(front.vipRows) ? 'frontRows' : '',
    premiumRows: Number.isNaN(front.premiumRows) || (front.vipRows >= 0 && !hasFront) ? 'frontRows' : '',
  };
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
    const saved = { ...numbers, backBench: draft.backBench, blocked: next.blocked ?? [] };
    if (onSavePlan) await onSavePlan({ ...saved, ...front });
    else if (!LIVE) await api.saveBusLayout!(bus.id, saved);
    toast.success(t('layoutEditor.saved', { plate: bus.plate }));
    onSaved();
    onClose();
  });
  const resetting = useAction(async () => {
    if (LIVE) return; // Only the demo has the button.
    await api.resetBusLayout!(bus.id);
    toast.success(t('layoutEditor.resetDone', { plate: bus.plate }));
    onSaved();
    onClose();
  });
  const error = saving.error ?? resetting.error;
  // The demo names the bookings in the way. The backend refuses while the bus has coming trips.
  const affected = ((error as { details?: { references?: string[] } } | null)?.details?.references) ?? [];

  const number = (name: keyof typeof errors, [min, max]: readonly [number, number]) => ({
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
        {plan === null && (
          <p className="mt-3 rounded-xl bg-accent-pale p-4 font-semibold">{t('layoutEditor.replaces')}</p>
        )}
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
          <Field
            as="select"
            label={t('layoutEditor.model')}
            value={modelOf({ ...numbers, backBench: draft.backBench })}
            onChange={(event: { target: { value: string } }) => {
              const model = SEAT_MODELS.find(({ id }) => id === event.target.value);
              if (!model) return;
              setDraft({
                ...draft,
                rows: String(model.rows),
                driverSide: String(MODEL_SIDES.driverSide),
                doorSide: String(MODEL_SIDES.doorSide),
                backBench: MODEL_SIDES.backBench,
                // Seats get other numbers, so the ones out of use would be others too.
                blocked: [],
              });
            }}
          >
            <option value="">{t('layoutEditor.ownPlan')}</option>
            {SEAT_MODELS.map(({ id, rows, seats: count }) => (
              <option key={id} value={id}>{t('layoutEditor.modelOption', { seats: count, rows })}</option>
            ))}
          </Field>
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
          {onSavePlan && (
            <>
              <Field label={t('layoutEditor.vipRows')} {...number('vipRows', [0, LAYOUT_LIMITS.rows[1]])} />
              <Field label={t('layoutEditor.premiumRows')} {...number('premiumRows', [0, LAYOUT_LIMITS.rows[1]])} />
            </>
          )}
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
              const seatClass = valid ? classOfRow(front, seat.row) : 'standard';
              const name = t('layoutEditor.seat', { id: seat.id, row: seat.row });
              return (
                <button
                  key={seat.id}
                  type="button"
                  className="seat"
                  data-status={off ? 'unavailable' : 'free'}
                  data-class={seatClass === 'standard' ? undefined : seatClass}
                  style={seatPlace(seat, next, 'up')}
                  aria-pressed={off}
                  aria-label={seatClass === 'standard' ? name : `${name}, ${t(`seatClass.${seatClass}`)}`}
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
