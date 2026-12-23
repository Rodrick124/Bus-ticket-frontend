import { Timer } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { secondsLeft } from '../domain/booking.ts';
import { useAction } from '../hooks.js';
import { useI18n } from '../state/language.tsx';
import type { IsoTime } from '../types/domain.ts';

/** Screen readers hear the time left at these points, not every second. */
const WARNINGS = [120, 60];

const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

interface Props {
  expiresAt: IsoTime;
  seatCount: number;
  /** Called once, when the hold runs out. */
  onExpire: () => void;
  /** Asks for more time. Leave it out when the server gives none. */
  onExtend?: () => Promise<void>;
}

/** How long the chosen seats stay held. */
export function HoldTimer({
  expiresAt, seatCount, onExpire, onExtend,
}: Props) {
  const { t, errorMessage } = useI18n();
  const extending = useAction(async () => { await onExtend?.(); });
  const problem = extending.error as { code?: string } | null;
  const [left, setLeft] = useState(() => secondsLeft(expiresAt));
  const expired = useRef(false);
  const latestOnExpire = useRef(onExpire);
  useEffect(() => { latestOnExpire.current = onExpire; });

  useEffect(() => {
    expired.current = false;
    const tick = () => {
      const next = secondsLeft(expiresAt);
      setLeft(next);
      if (next === 0 && !expired.current) {
        expired.current = true;
        latestOnExpire.current();
      }
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [expiresAt]);

  const isLow = left <= WARNINGS[0]!;
  const warning = WARNINGS.find((mark) => left <= mark && left > mark - 5);
  return (
    <div
      className={`flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl px-4 py-3 ${isLow ? 'bg-alert-pale' : 'bg-accent-pale'}`}
    >
      <Timer size={20} className="flex-none" aria-hidden="true" />
      <p className="font-semibold">
        {t('hold.heldFor', { count: seatCount })}{' '}
        <span role="timer" className="tabular-nums" aria-label={t('hold.timeLeft', { time: clock(left) })}>
          {clock(left)}
        </span>
      </p>
      <p className="text-sm">{t('hold.afterThat', { count: seatCount })}</p>
      {isLow && onExtend && (
        <button
          type="button"
          className="button button-quiet ml-auto min-h-10 px-4 py-1.5 text-sm"
          disabled={extending.busy}
          onClick={() => extending.run()}
        >
          {t('hold.extend')}
        </button>
      )}
      {problem && (
        <p role="alert" className="basis-full text-sm font-semibold text-alert">
          {problem.code ? errorMessage({ code: problem.code }) : t('common.checkConnection')}
        </p>
      )}
      <p role="status" className="sr-only">
        {warning ? t('hold.warning', { count: Math.round(warning / 60) }) : ''}
      </p>
    </div>
  );
}
