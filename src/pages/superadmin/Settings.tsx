// The platform's rules, when the backend is connected. The demo has its own page, with settings
// from before the backend: src/pages/admin/Settings.tsx.
import { Plus, X } from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { api } from '../../api/index.js';
import { ErrorAlert, Field } from '../../components/ui.jsx';
import { useAction } from '../../hooks.js';
import { useI18n } from '../../state/language.tsx';
import type { PlatformRules, RefundStep, RuleLimit } from '../../types/settings.ts';
import { Loaded, PageHeading, Panel } from '../agency/shared.jsx';
import { smallButton, type Change } from '../live/shared.tsx';

const BOOKING_FIELDS = {
  paymentWindowMinutes: 'minutes', seatHoldMinutes: 'minutes', cancelCutoffHours: 'hours', reminderHours: 'hours',
  maxUnpaidBookings: 'bookings', maxUnpaidSeats: 'seats',
} as const;
const SECURITY_FIELDS = { maxFailedSignIns: 'tries', lockMinutes: 'minutes', sessionDays: 'days' } as const;
type BookingField = keyof typeof BOOKING_FIELDS;
type SecurityField = keyof typeof SECURITY_FIELDS;
type Name = BookingField | SecurityField;

/** The number, or NaN when it is not a whole one in the range. */
function parse(text: string, [low, high]: readonly [number, number]) {
  const value = /^\d+$/.test(text.trim()) ? Number(text) : NaN;
  return value >= low && value <= high ? value : NaN;
}

function useNumbers<Key extends Name>(units: Record<Key, string>, saved: Record<Key, number>, defaults: Record<Key, number>, rules: PlatformRules) {
  const { t, formatNumber } = useI18n();
  const names = Object.keys(units) as Key[];
  const [texts, setTexts] = useState(() => Object.fromEntries(names.map((name) => [name, String(saved[name])])) as Record<Key, string>);
  const [checked, setChecked] = useState(false);
  const values = Object.fromEntries(names.map((name) => [name, parse(texts[name], rules.limits[name])])) as Record<Key, number>;
  const fields = names.map((name) => {
    const [low, high] = rules.limits[name];
    const unit = t(`settingUnit.${units[name]}`);
    return (
      <Field
        key={name}
        label={t(`ruleName.${name}`)}
        hint={`${t('platformSettings.limits', { low, high: formatNumber(high), unit })} ${t('platformRules.usual', { value: formatNumber(defaults[name]) })}`}
        inputMode="numeric"
        autoComplete="off"
        value={texts[name]}
        error={checked && Number.isNaN(values[name]) ? 'outOfRange' : undefined}
        onChange={(event: Change) => setTexts({ ...texts, [name]: event.target.value })}
      />
    );
  });
  return {
    fields, values, check: () => setChecked(true), isValid: names.every((name) => !Number.isNaN(values[name])),
  };
}

function RulesForm({ label, busy, error, onSubmit, children }: {
  label: string; busy: boolean; error: { code?: string; message?: string } | null; onSubmit: () => void; children: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <form
      noValidate
      aria-label={label}
      className="grid gap-5 p-5"
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      {children}
      {error && <ErrorAlert error={error} title={t('agency.changeFailed')} />}
      <div><button type="submit" className="button" disabled={busy}>{t('platformSettings.save')}</button></div>
    </form>
  );
}

type StepText = { key: number; hours: string; percent: string };
let nextKey = 0;
const toText = ({ hoursBefore, percent }: RefundStep): StepText => {
  nextKey += 1;
  return { key: nextKey, hours: String(hoursBefore), percent: String(percent) };
};

/** The steps, longest notice first, or the code of what is wrong with them. */
function readSteps(texts: StepText[], hours: readonly [number, number]): RefundStep[] | string {
  const steps = texts
    .map((step) => ({ hoursBefore: parse(step.hours, hours), percent: parse(step.percent, [0, 100]) }))
    .sort((a, b) => b.hoursBefore - a.hoursBefore);
  if (steps.some((step) => Number.isNaN(step.hoursBefore) || Number.isNaN(step.percent))) return 'refundStep';
  const isFalling = steps.every((step, index) => {
    const before = steps[index - 1];
    return !before || (step.hoursBefore < before.hoursBefore && step.percent <= before.percent);
  });
  return isFalling ? steps : 'refundOrder';
}

function RefundSteps({ steps, setSteps, rules, error }: {
  steps: StepText[]; setSteps: (steps: StepText[]) => void; rules: PlatformRules; error: string;
}) {
  const { t, fieldError, formatNumber } = useI18n();
  const change = (key: number, part: Partial<StepText>) =>
    setSteps(steps.map((step) => (step.key === key ? { ...step, ...part } : step)));
  const [fewest, most] = rules.limits.refundSteps;
  return (
    <fieldset className="grid gap-3 rounded-2xl border border-line p-4" aria-describedby={error ? 'refund-error' : undefined}>
      <legend className="px-1 font-semibold">{t('platformRules.refunds')}</legend>
      <p className="text-sm text-ink-soft">{t('platformRules.refundsHint')}</p>
      {steps.map((step, index) => (
        <div key={step.key} className="flex flex-wrap items-end gap-3">
          <Field
            className="min-w-28 flex-1 sm:max-w-56"
            label={t('platformRules.stepHours', { number: index + 1 })}
            inputMode="numeric"
            autoComplete="off"
            value={step.hours}
            onChange={(event: Change) => change(step.key, { hours: event.target.value })}
          />
          <Field
            className="min-w-28 flex-1 sm:max-w-56"
            label={t('platformRules.stepPercent', { number: index + 1 })}
            inputMode="numeric"
            autoComplete="off"
            value={step.percent}
            onChange={(event: Change) => change(step.key, { percent: event.target.value })}
          />
          {steps.length > fewest && (
            <button
              type="button"
              className="mb-1 grid size-11 place-items-center rounded-full hover:bg-canvas"
              aria-label={t('platformRules.removeStep', { number: index + 1 })}
              onClick={() => setSteps(steps.filter((item) => item.key !== step.key))}
            >
              <X size={18} aria-hidden="true" />
            </button>
          )}
        </div>
      ))}
      {error && <p id="refund-error" role="alert" className="text-sm font-medium text-alert">{fieldError(error)}</p>}
      {steps.length < most && (
        <div>
          <button type="button" className={`${smallButton} button-quiet`} onClick={() => setSteps([...steps, { ...toText({ hoursBefore: 0, percent: 0 }), hours: '', percent: '' }])}>
            <Plus size={16} aria-hidden="true" />
            {t('platformRules.addStep')}
          </button>
        </div>
      )}
      <p className="text-sm text-ink-soft">
        {t('platformRules.usualRefunds', {
          list: rules.defaults.bookings.refundSteps
            .map(({ hoursBefore, percent }) => t('platformRules.stepText', { hours: formatNumber(hoursBefore), percent }))
            .join(', '),
        })}
      </p>
    </fieldset>
  );
}

function BookingForm({ rules, onSaved }: { rules: PlatformRules; onSaved: (rules: PlatformRules) => void }) {
  const { t } = useI18n();
  const numbers = useNumbers<BookingField>(BOOKING_FIELDS, rules.bookings, rules.defaults.bookings, rules);
  const [steps, setSteps] = useState(() => rules.bookings.refundSteps.map(toText));
  const [error, setError] = useState('');
  const saving = useAction(async (refundSteps: RefundStep[]) => {
    const saved = await api.savePlatformRules('bookings', { ...numbers.values, refundSteps }, rules.version);
    setSteps(saved.bookings.refundSteps.map(toText));
    toast.success(t('platformSettings.saved'));
    onSaved(saved);
  });
  return (
    <RulesForm
      label={t('platformRules.bookings')}
      busy={saving.busy}
      error={saving.error}
      onSubmit={() => {
        numbers.check();
        const read = readSteps(steps, rules.limits.refundHours);
        setError(typeof read === 'string' ? read : '');
        if (numbers.isValid && typeof read !== 'string') saving.run(read);
      }}
    >
      <p className="text-sm text-ink-soft">{t('platformRules.bookingsHint')}</p>
      <div className="grid gap-4 sm:grid-cols-2">{numbers.fields}</div>
      <RefundSteps steps={steps} setSteps={setSteps} rules={rules} error={error} />
    </RulesForm>
  );
}

function SecurityForm({ rules, onSaved }: { rules: PlatformRules; onSaved: (rules: PlatformRules) => void }) {
  const { t } = useI18n();
  const numbers = useNumbers<SecurityField>(SECURITY_FIELDS, rules.security, rules.defaults.security, rules);
  const saving = useAction(async () => {
    const saved = await api.savePlatformRules('security', numbers.values, rules.version);
    toast.success(t('platformSettings.saved'));
    onSaved(saved);
  });
  return (
    <RulesForm
      label={t('platformSettings.security')}
      busy={saving.busy}
      error={saving.error}
      onSubmit={() => {
        numbers.check();
        if (numbers.isValid) saving.run();
      }}
    >
      <p className="text-sm text-ink-soft">{t('platformRules.securityHint')}</p>
      <div className="grid gap-4 sm:grid-cols-3">{numbers.fields}</div>
    </RulesForm>
  );
}

export function PlatformRulesPage() {
  const { t, formatDateTime } = useI18n();
  return (
    <>
      <PageHeading title={t('platformSettings.title')} />
      <Loaded id="platform-rules" load={api.getPlatformRules} title={t('platformSettings.loadFailed')}>
        {(rules: PlatformRules, { setData }) => (
          <div className="grid gap-6">
            <p className="text-ink-soft">
              {rules.updatedAt
                ? t('platformSettings.lastSaved', { date: formatDateTime(rules.updatedAt), name: rules.updatedBy ?? '' })
                : t('platformRules.unchanged')}
            </p>
            <Panel title={t('platformRules.bookings')}><BookingForm rules={rules} onSaved={setData} /></Panel>
            <Panel title={t('platformSettings.security')}><SecurityForm rules={rules} onSaved={setData} /></Panel>
            <Panel title={t('commission.title')}>
              <p className="p-5">
                {t('platformRules.commission')}{' '}
                <Link className="link" to="/admin/fees">{t('platformRules.openCommission')}</Link>
              </p>
            </Panel>
          </div>
        )}
      </Loaded>
    </>
  );
}
