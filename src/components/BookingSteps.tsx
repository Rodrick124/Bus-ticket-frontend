import { Check } from 'lucide-react';
import { useI18n } from '../state/language.tsx';

export const BOOKING_STEPS = ['seats', 'details', 'payment', 'done'] as const;
export type BookingStep = typeof BOOKING_STEPS[number];

/** Where the passenger is in booking: seats, then details, then payment, then the ticket. */
export function BookingSteps({ current }: { current: BookingStep }) {
  const { t } = useI18n();
  const position = BOOKING_STEPS.indexOf(current);
  return (
    <nav aria-label={t('steps.label')} className="print:hidden">
      <ol className="flex flex-wrap items-center gap-x-2 gap-y-2 text-sm">
        {BOOKING_STEPS.map((step, index) => {
          const isDone = index < position;
          const isCurrent = index === position;
          return (
            <li key={step} className="flex items-center gap-2">
              <span
                aria-current={isCurrent ? 'step' : undefined}
                className={`flex items-center gap-2 rounded-full py-1 pr-3 pl-1 ${isCurrent ? 'bg-brand-pale font-semibold text-brand-deep' : 'text-ink-soft'}`}
              >
                <span
                  aria-hidden="true"
                  className={`grid size-6 place-items-center rounded-full text-xs ${isDone || isCurrent ? 'bg-brand-deep text-white' : 'border border-control'}`}
                >
                  {isDone ? <Check size={14} strokeWidth={3} /> : index + 1}
                </span>
                {t(`steps.${step}`)}
                {isDone && <span className="sr-only">{t('steps.completed')}</span>}
              </span>
              {index < BOOKING_STEPS.length - 1 && (
                <span aria-hidden="true" className="h-px w-4 bg-control" />
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
