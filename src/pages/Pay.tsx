// Paying a reservation online, and following the payment until the provider answers.
// The status comes from asking the server every few seconds, or at once when a live update says that
// the booking changed.
import {
  CircleCheck, CircleX, Hourglass, Smartphone,
} from 'lucide-react';
import {
  useEffect, useRef, useState, type ChangeEvent, type ReactNode,
} from 'react';
import {
  Link, Navigate, useParams, useSearchParams,
} from 'react-router';
import { toast } from 'sonner';
import { api } from '../api/index.js';
import { BookingSteps } from '../components/BookingSteps.tsx';
import {
  Alert, ErrorAlert, Field, LoadError, Loading, PreviewTool,
} from '../components/ui.jsx';
import { config, LIVE } from '../config.ts';
import { canPayOnline, isMobileMoney } from '../domain/booking.ts';
import { bookingRoom } from '../domain/liveUpdates.ts';
import { phoneError } from '../domain/validation.ts';
import { useAction, useLoad, useTitle } from '../hooks.js';
import { realtime } from '../services/realtime.ts';
import { useI18n } from '../state/language.tsx';
import { useRealtime } from '../state/realtime.tsx';
import type {
  Booking, Payment, PaymentMethod, PaymentStatus,
} from '../types/domain.ts';

/** The backend limits how many requests one connection can make in 15 minutes. */
const POLL_SECONDS = LIVE ? 6 : 3;
/** Live updates tell us when something happens, so asking is only a safety net. */
const LIVE_POLL_SECONDS = 15;

/** Ask for the payment's status every few seconds while it waits. */
function usePayment(id: string, booking: Booking) {
  const loaded = useLoad(`payment-${id}`, () => api.getPayment!(id));
  const payment = loaded.data as Payment | undefined;
  // The setter changes on every render, so the timer reads the latest one.
  const setData = useRef(loaded.setData);
  useEffect(() => { setData.current = loaded.setData; });
  const isPending = payment?.status === 'pending';
  const checkNow = useRef<(() => void) | null>(null);
  const room = booking.id ? bookingRoom(booking.id) : '';
  useEffect(() => {
    if (!isPending) return undefined;
    let active = true;
    let checkedAt = Date.now();
    const check = () => {
      checkedAt = Date.now();
      api.getPayment!(id).then(
        (next: Payment) => { if (active) setData.current(next); },
        // A failed check is tried again on the next tick.
        () => {},
      );
    };
    checkNow.current = check;
    const timer = setInterval(() => {
      const recent = Date.now() - checkedAt < LIVE_POLL_SECONDS * 1000;
      if (!(realtime.isFollowing(room) && recent)) check();
    }, POLL_SECONDS * 1000);
    return () => {
      active = false;
      checkNow.current = null;
      clearInterval(timer);
    };
  }, [id, isPending, room]);
  useRealtime((event) => {
    const isAboutIt = event.type === 'booking:updated' && event.data.reference === booking.reference;
    if (isAboutIt || event.type === 'resync' || event.type === 'changed') checkNow.current?.();
  }, room ? [room] : []);
  return { ...loaded, payment, setPayment: loaded.setData as (next: Payment) => void };
}

const statusText: Record<PaymentStatus, string> = {
  initiating: 'pay.initiatingText',
  pending: 'pay.pendingCard',
  successful: 'pay.successfulText',
  failed: 'pay.failedText',
  cancelled: 'pay.cancelledText',
};

const icons: Record<PaymentStatus, typeof Hourglass> = {
  initiating: Hourglass,
  pending: Smartphone,
  successful: CircleCheck,
  failed: CircleX,
  cancelled: CircleX,
};

function StatusPanel({ status, method, refundDue = false, children }: {
  status: PaymentStatus, method: PaymentMethod, refundDue?: boolean, children?: ReactNode,
}) {
  const { t } = useI18n();
  const Icon = icons[status];
  const tone = status === 'successful'
    ? 'bg-brand-pale text-brand-deep'
    : status === 'failed' || status === 'cancelled' ? 'bg-alert-pale text-alert' : 'bg-accent-pale';
  let text = statusText[status];
  if (status === 'pending' && isMobileMoney(method)) text = 'pay.pendingPhone';
  if (refundDue) text = 'pay.refundDueText';
  return (
    <section className="card p-6 text-center sm:p-10" aria-labelledby="pay-status">
      <span className={`mx-auto mb-5 grid size-16 place-items-center rounded-full ${tone}`}>
        <Icon size={30} strokeWidth={1.75} aria-hidden="true" />
      </span>
      <div role="status">
        <h2 id="pay-status" className="text-2xl">{t(`paymentStatus.${status}`)}</h2>
        <p className="mx-auto mt-2 max-w-[50ch] text-ink-soft">
          {t(text, { method: t(`paymentMethod.${method}`) })}
        </p>
      </div>
      {children && <div className="mt-6 flex flex-wrap justify-center gap-3">{children}</div>}
    </section>
  );
}

function PaymentProgress({ booking, paymentId, onRetry }: {
  booking: Booking, paymentId: string, onRetry: () => void,
}) {
  const { t } = useI18n();
  const {
    payment, error, reload, setPayment,
  } = usePayment(paymentId, booking);
  const cancelling = useAction(async () => {
    if (!LIVE) setPayment(await api.cancelPayment!(paymentId));
  });
  const settling = useAction(async (outcome: 'successful' | 'failed') => {
    const result = await api.previewSettlePayment!(paymentId, outcome);
    setPayment(result.payment);
  });

  if (error) return <LoadError error={error} onRetry={reload} title={t('pay.statusFailed')} />;
  if (!payment) return <Loading>{t('pay.checking')}</Loading>;

  const hasTicket = payment.status === 'successful' && !payment.refundDue;
  const ticketLink = (
    <Link
      className="button"
      to={`/bookings/${booking.reference}`}
      state={hasTicket ? { paid: true } : undefined}
    >
      {t(hasTicket ? 'pay.viewTicket' : 'pay.viewBooking')}
    </Link>
  );
  let actions;
  if (payment.status === 'pending') {
    // The backend can't cancel a payment that waits for the provider. It ends by itself.
    if (LIVE) {
      actions = payment.url
        && <a className="button button-accent" href={payment.url}>{t('pay.openProvider')}</a>;
    } else actions = (
      <button
        type="button"
        className="button button-quiet"
        disabled={cancelling.busy}
        onClick={() => cancelling.run()}
      >
        {t('pay.cancel')}
      </button>
    );
  } else if (payment.status === 'successful') actions = ticketLink;
  else {
    actions = (
      <>
        <button type="button" className="button" onClick={onRetry}>{t('pay.tryAgain')}</button>
        {ticketLink}
      </>
    );
  }

  return (
    <>
      <StatusPanel
        status={payment.status}
        method={payment.method}
        refundDue={payment.refundDue}
      >
        {actions}
      </StatusPanel>
      {LIVE && payment.status === 'pending' && (
        <p className="mt-4 text-center text-ink-soft">{t('pay.endsAlone')}</p>
      )}
      {payment.status !== 'successful' && payment.status !== 'pending' && canPayOnline(booking) && (
        <p className="mt-4 text-center text-ink-soft">{t('pay.agencyStill')}</p>
      )}
      {cancelling.error && (
        <div className="mt-4"><ErrorAlert error={cancelling.error} title={t('pay.cancelFailed')} /></div>
      )}
      {(config.preview || payment.canSimulate) && payment.status === 'pending' && (
        <div className="mt-6">
          <PreviewTool shown>
            <p className="my-2">{t(config.preview ? 'pay.previewText' : 'pay.testText')}</p>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                className="button button-quiet"
                disabled={settling.busy}
                onClick={() => settling.run('successful')}
              >
                {t('pay.previewApprove')}
              </button>
              <button
                type="button"
                className="button button-quiet"
                disabled={settling.busy}
                onClick={() => settling.run('failed')}
              >
                {t('pay.previewDecline')}
              </button>
            </div>
            {settling.error && <ErrorAlert error={settling.error} title={t('pay.statusFailed')} />}
          </PreviewTool>
        </div>
      )}
    </>
  );
}

function PaymentForm({ booking, onStarted }: {
  booking: Booking, onStarted: (payment: Payment) => void,
}) {
  const { t, formatMoney } = useI18n();
  const [method, setMethod] = useState<PaymentMethod>(config.paymentMethods[0] ?? 'mtn');
  const [phone, setPhone] = useState(booking.contact.phone ?? '');
  const [phoneProblem, setPhoneProblem] = useState('');
  const starting = useAction(async () => {
    onStarted(await api.startPayment!(booking.reference, { method, phone: phone.trim() }));
  });

  function submit(event: { preventDefault: () => void, currentTarget: HTMLFormElement }) {
    event.preventDefault();
    const problem = isMobileMoney(method) ? phoneError(phone) : '';
    setPhoneProblem(problem);
    if (problem) (event.currentTarget.elements.namedItem('payPhone') as HTMLElement)?.focus();
    else starting.run();
  }

  if (starting.busy) {
    return <StatusPanel status="initiating" method={method} />;
  }
  return (
    <form noValidate onSubmit={submit} className="card grid gap-5 p-5 sm:p-8">
      <fieldset>
        <legend className="mb-3 text-xl font-semibold">{t('checkout.payMethod')}</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {config.paymentMethods.map((id) => (
            <label
              key={id}
              className={`flex cursor-pointer items-center gap-3 rounded-xl border p-4 font-semibold ${method === id ? 'border-brand-deep bg-brand-pale' : 'border-line hover:border-brand'}`}
            >
              <input
                type="radio"
                className="size-5"
                name="method"
                value={id}
                checked={method === id}
                onChange={() => setMethod(id)}
              />
              {t(`paymentMethod.${id}`)}
            </label>
          ))}
        </div>
      </fieldset>
      {isMobileMoney(method)
        ? (
          <Field
            label={t('checkout.payPhone')}
            hint={t('checkout.payPhoneHint')}
            name="payPhone"
            type="tel"
            autoComplete="tel"
            value={phone}
            error={phoneProblem || undefined}
            onChange={(event: ChangeEvent<HTMLInputElement>) => {
              setPhone(event.target.value);
              setPhoneProblem('');
            }}
          />
        )
        : <p className="text-ink-soft">{t('checkout.cardText')}</p>}
      {config.preview && <p className="text-sm text-ink-soft">{t('checkout.payPreview')}</p>}
      {starting.error && <ErrorAlert error={starting.error} title={t('pay.startFailed')} />}
      <button type="submit" className="button button-accent">
        {t('pay.submit', { total: formatMoney(booking.total) })}
      </button>
    </form>
  );
}

export function Pay() {
  const { t, formatMoney } = useI18n();
  const { reference = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const paymentId = params.get('payment');
  useTitle(t('pay.title'));
  const loaded = useLoad(`booking-${reference}-${paymentId}`, () => api.getBooking!(reference));
  const booking = loaded.data as Booking | undefined;

  let body;
  if (loaded.loading && !booking) body = <Loading>{t('booking.loading')}</Loading>;
  else if (loaded.error || !booking) {
    body = <LoadError error={loaded.error} onRetry={loaded.reload} heading={t('pay.title')} />;
  } else if (paymentId) {
    body = (
      <PaymentProgress
        booking={booking}
        paymentId={paymentId}
        onRetry={() => setParams({}, { replace: true })}
      />
    );
  } else if (!canPayOnline(booking)) {
    body = (
      <Alert title={t(booking.status === 'paid' ? 'pay.alreadyPaid' : 'pay.notPayable')}>
        <Link className="link" to={`/bookings/${reference}`}>{t('pay.viewBooking')}</Link>
      </Alert>
    );
  } else {
    body = (
      <PaymentForm
        booking={booking}
        onStarted={(payment) => {
          setParams({ payment: payment.id }, { replace: true });
          if (payment.alreadyStarted) toast.info(t('pay.alreadyStarted'));
          else if (payment.url) window.location.assign(payment.url);
        }}
      />
    );
  }

  // Without online payment, the booking says how to pay. A payment made earlier can still be followed.
  if (!config.payOnline && !paymentId) return <Navigate to={`/bookings/${reference}`} replace />;

  return (
    <div className="wrap max-w-[48rem] py-8 lg:py-10">
      <div className="mb-5"><BookingSteps current="payment" /></div>
      <Link className="link" to={`/bookings/${reference}`}>{t('pay.backToBooking')}</Link>
      <h1 className="mt-5 text-2xl">{t('pay.title')}</h1>
      {booking && (
        <p className="mt-1 mb-6 text-ink-soft">
          {t('pay.summary', { reference: booking.reference, total: formatMoney(booking.total) })}
        </p>
      )}
      {body}
    </div>
  );
}
