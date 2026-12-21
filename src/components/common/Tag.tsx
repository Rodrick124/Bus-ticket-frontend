import type { ReactNode } from 'react';
import {
  bookingState, paymentState, tripPhase, type BookingState, type PaymentState, type TripPhase,
} from '../../domain/booking.ts';
import { useI18n } from '../../state/language.tsx';
import type { Booking, PaymentRecord } from '../../types/domain.ts';

type Tone = 'good' | 'waiting' | 'quiet' | 'bad';

const tones: Record<Tone, string> = {
  good: 'bg-brand-pale text-brand-deep',
  waiting: 'bg-accent-pale text-[#a63515]',
  quiet: 'bg-steel text-ink',
  bad: 'bg-alert-pale text-alert',
};

/** A short status. The words carry the meaning, so color is only a hint. */
export function Tag({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-sm font-semibold whitespace-nowrap ${tones[tone]}`}
    >
      <span className="size-1.5 flex-none rounded-full bg-current" aria-hidden="true" />
      {children}
    </span>
  );
}

const bookingTones: Record<BookingState, Tone> = {
  reserved: 'waiting', confirmed: 'good', completed: 'quiet', cancelled: 'bad', expired: 'quiet',
};
const paymentTones: Record<PaymentState, Tone> = {
  due: 'waiting', paid: 'good', refundDue: 'waiting', refunded: 'quiet', none: 'quiet',
};
const tripTones: Record<TripPhase, Tone> = {
  scheduled: 'good', underway: 'good', completed: 'quiet', cancelled: 'bad',
};
const recordTones: Record<PaymentRecord['status'], Tone> = {
  successful: 'good', pending: 'waiting', failed: 'bad', cancelled: 'quiet',
};

export function BookingTag({ booking }: { booking: Booking }) {
  const { t } = useI18n();
  const state = bookingState(booking);
  return <Tag tone={bookingTones[state]}>{t(`bookingState.${state}`)}</Tag>;
}

export function PaymentTag({ booking }: { booking: Booking }) {
  const { t } = useI18n();
  const state = paymentState(booking);
  return <Tag tone={paymentTones[state]}>{t(`paymentState.${state}`)}</Tag>;
}

export function TripTag({ booking }: { booking: Booking }) {
  const { t } = useI18n();
  const phase = tripPhase(booking);
  return <Tag tone={tripTones[phase]}>{t(`tripPhase.${phase}`)}</Tag>;
}

export function RecordTag({ status }: { status: PaymentRecord['status'] }) {
  const { t } = useI18n();
  return <Tag tone={recordTones[status]}>{t(`recordStatus.${status}`)}</Tag>;
}
