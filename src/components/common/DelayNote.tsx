import { expectedDeparture } from '../../domain/booking.ts';
import { formatDuration, formatTime } from '../../domain/time.ts';
import { useI18n } from '../../state/language.tsx';
import type { Trip } from '../../types/domain.ts';

/** Trip times show the plan. This says when the bus now leaves, if that is later. */
export function DelayNote({ trip, className = '' }: { trip: Trip; className?: string }) {
  const { t } = useI18n();
  if (!trip.delayMinutes || trip.cancelled) return null;
  return (
    <p className={`text-sm font-semibold text-alert ${className}`}>
      {t('trip.delayed', {
        duration: formatDuration(trip.delayMinutes), time: formatTime(expectedDeparture(trip)),
      })}
    </p>
  );
}
