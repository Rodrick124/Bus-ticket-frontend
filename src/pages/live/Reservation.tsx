// One booking, for staff: its ticket, taking cash, correcting names, cancelling and refunds.
import { Printer } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, Navigate, useParams } from 'react-router';
import { toast } from 'sonner';
import { api } from '../../api/index.js';
import { BookingQr, DownloadBooking } from '../../components/BookingActions.tsx';
import { Can } from '../../components/guards.tsx';
import { ConfirmDialog } from '../../components/modals/ConfirmDialog.tsx';
import { Field, StatusTag } from '../../components/ui.jsx';
import { PERMISSIONS } from '../../constants/permissions.ts';
import { holdsSeats, isTicket } from '../../domain/booking.ts';
import { bookingUpdates } from '../../domain/liveUpdates.ts';
import { customerErrors, idErrors, nameError } from '../../domain/validation.ts';
import { useI18n } from '../../state/language.tsx';
import type { StaffBooking } from '../../types/operations.ts';
import {
  Loaded, PageHeading, Panel, Problem, useChange, useStaffBase,
} from '../agency/shared.jsx';
import { RefundActions } from './RefundActions.tsx';
import { useBookingsPath, useIsAdmin, type Change } from './shared.tsx';

interface Props {
  booking: StaffBooking;
  onChange: (booking: StaffBooking) => void;
}

function Ticket({ booking }: { booking: StaffBooking }) {
  const { t } = useI18n();
  const paid = isTicket(booking);
  return (
    <Panel title={t(paid ? 'ticket.title' : 'booking.dueTitle')} className="lg:col-span-2">
      <div className="flex flex-wrap items-center gap-6 p-5">
        {(booking.ticket || !paid) && (
          <div className="rounded-2xl border border-line bg-white p-3">
            <BookingQr reference={booking.reference} code={booking.ticket?.code} size={132} />
          </div>
        )}
        <div className="grid min-w-0 flex-1 basis-60 gap-4">
          {booking.ticket && (
            <p>{t('ticket.number')}{' '}<span className="reference font-semibold">{booking.ticket.number}</span></p>
          )}
          <p>{t(paid ? 'ticket.qrText' : 'booking.qrText')}</p>
          <div className="flex flex-wrap gap-3 print:hidden">
            <button type="button" className="button" onClick={() => window.print()}>
              <Printer size={18} aria-hidden="true" />
              {t('agent.printTicket')}
            </button>
            <DownloadBooking booking={booking} className="button button-quiet" />
          </div>
        </div>
      </div>
    </Panel>
  );
}

function TakeCash({ booking, onChange }: Props) {
  const { t, formatMoney } = useI18n();
  const isAdmin = useIsAdmin();
  const [open, setOpen] = useState(false);
  const total = formatMoney(booking.total);
  const paying = useChange(() => api.payReservation(booking.id), (paid: StaffBooking) => {
    toast.success(t('reservations.cashTaken'));
    onChange(paid);
  });
  return (
    <Panel title={t('agency.recordPayment')} className="print:hidden">
      <div className="grid gap-4 p-5">
        <p className="text-lg font-semibold">{t('agency.amountDue', { total })}</p>
        <button type="button" className="button justify-self-start" onClick={() => setOpen(true)}>
          {t('reservations.takeCash')}
        </button>
        <ConfirmDialog
          open={open}
          onClose={() => setOpen(false)}
          title={t(isAdmin ? 'reservations.cashTitleAdmin' : 'reservations.cashTitle', { total })}
          confirmLabel={t('reservations.cashYes')}
          cancelLabel={t('reservations.cashNo')}
          busy={paying.busy}
          error={<Problem error={paying.error} />}
          onConfirm={() => paying.run()}
        >
          <p>{t(isAdmin ? 'reservations.cashTextAdmin' : 'reservations.cashText')}</p>
        </ConfirmDialog>
      </div>
    </Panel>
  );
}

function Cancel({ booking, onChange }: Props) {
  const { t, formatMoney } = useI18n();
  const isAdmin = useIsAdmin();
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState('');
  const [open, setOpen] = useState(false);
  const cancelling = useChange(
    () => api.cancelReservation(booking.id, reason),
    (cancelled: StaffBooking) => {
      toast.success(t('booking.cancelDone', { reference: cancelled.reference }));
      onChange(cancelled);
    },
  );
  const back = booking.refundIfCancelled ?? 0;
  return (
    <Panel title={t('booking.cancel')} className="print:hidden">
      <form
        className="grid gap-4 p-5"
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          // The company sees why an administrator stepped in.
          const isShort = isAdmin && reason.trim().length < 5;
          setProblem(isShort ? 'reason' : '');
          if (!isShort) setOpen(true);
        }}
      >
        <Field
          label={t('agency.reason')}
          hint={isAdmin ? undefined : t('apply.optional')}
          maxLength={500}
          value={reason}
          error={problem}
          onChange={(event: Change) => setReason(event.target.value)}
        />
        <button type="submit" className="button button-quiet">{t('booking.cancel')}</button>
      </form>
      <ConfirmDialog
        open={open}
        onClose={() => setOpen(false)}
        title={t('booking.cancelTitle')}
        confirmLabel={t('agency.yesCancel')}
        cancelLabel={t('booking.keep')}
        busy={cancelling.busy}
        error={<Problem error={cancelling.error} />}
        onConfirm={() => cancelling.run()}
      >
        <p>
          {booking.status === 'paid'
            ? t(back > 0 ? 'reservations.returns' : 'reservations.returnsNothing', {
              amount: formatMoney(back), total: formatMoney(booking.total),
            })
            : t('reservations.freesSeats')}
        </p>
      </ConfirmDialog>
    </Panel>
  );
}

function EditPeople({ booking, onChange }: Props) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const people = booking.passengers ?? [];
  const [contact, setContact] = useState(() => ({ ...booking.contact }));
  const [names, setNames] = useState<Record<string, string>>(
    () => Object.fromEntries(people.map(({ seat, name }) => [seat, name])),
  );
  const [ids, setIds] = useState<Record<string, string>>(
    () => Object.fromEntries(people.map(({ seat, idNumber }) => [seat, idNumber ?? ''])),
  );
  const [checked, setChecked] = useState<Record<string, string>>({});
  const saving = useChange(
    () => api.updateReservation(booking.id, { names, ids, contact }),
    (saved: StaffBooking) => {
      toast.success(t('agency.saved'));
      setOpen(false);
      onChange(saved);
    },
  );
  const errors = { ...saving.errors as Record<string, string>, ...checked };
  const contactField = (name: keyof typeof contact) => ({
    value: contact[name],
    error: errors[name],
    autoComplete: 'off',
    onChange: (event: Change) => setContact({ ...contact, [name]: event.target.value }),
  });
  return (
    <Panel title={t('reservations.people')} className="lg:col-span-2 print:hidden">
      <div className="p-5">
        {!open && (
          <button type="button" className="button button-quiet" onClick={() => setOpen(true)}>
            {t('reservations.edit')}
          </button>
        )}
        {open && (
          <form
            noValidate
            className="grid gap-4"
            onSubmit={(event: FormEvent) => {
              event.preventDefault();
              const problems: Record<string, string> = {
                ...customerErrors(contact), ...idErrors(Object.keys(ids), ids),
              };
              for (const seat of Object.keys(names)) {
                if (nameError(names[seat])) problems[`passenger-${seat}`] = 'passengerName';
              }
              setChecked(problems);
              if (!Object.keys(problems).length) saving.run();
            }}
          >
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label={t('account.name')} {...contactField('name')} />
              <Field label={t('account.phone')} type="tel" {...contactField('phone')} />
              <Field label={t('agency.emailOptional')} type="email" {...contactField('email')} />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              {people.flatMap(({ seat }) => [
                <Field
                  key={seat}
                  label={t('counterSale.nameOf', { seat })}
                  autoComplete="off"
                  value={names[seat] ?? ''}
                  error={errors[`passenger-${seat}`]}
                  onChange={(event: Change) => setNames({ ...names, [seat]: event.target.value })}
                />,
                <Field
                  key={`id-${seat}`}
                  label={t('passengerId.seat', { seat })}
                  autoComplete="off"
                  maxLength={30}
                  value={ids[seat] ?? ''}
                  error={errors[`id-${seat}`]}
                  onChange={(event: Change) => setIds({ ...ids, [seat]: event.target.value })}
                />,
              ])}
            </div>
            <Problem error={saving.error} />
            <div className="flex flex-wrap gap-3">
              <button type="submit" className="button" disabled={saving.busy}>{t('agency.save')}</button>
              <button type="button" className="button button-quiet" onClick={() => setOpen(false)}>
                {t('agency.close')}
              </button>
            </div>
          </form>
        )}
      </div>
    </Panel>
  );
}

function Refunds({ booking, onChange }: Props) {
  const { t, formatMoney } = useI18n();
  return (
    <Panel title={t('reservations.refunds')} className="lg:col-span-2">
      <ul className="divide-y divide-line">
        {booking.refunds.map((refund) => (
          <li key={refund.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
            <p>
              <span className="font-semibold tabular-nums">{formatMoney(refund.amount)}</span>
              {' · '}
              {refund.state === 'payout' && !refund.inCash
                ? t('refundAdmin.payoutOnline') : t(`refundState.${refund.state}`)}
              {refund.failure && <span className="block text-sm break-words text-ink-soft">{refund.failure}</span>}
            </p>
            <Can permission={PERMISSIONS.REFUNDS_MANAGE}>
              <RefundActions
                refund={refund}
                customer={booking.contact.name}
                name={formatMoney(refund.amount)}
                onDone={async () => onChange(await api.getReservation(booking.id))}
              />
            </Can>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

/**
 * For administrators: gives money back after the trip, or on top of what a cancelled booking
 * returned. A coming booking is cancelled first, or its seats would stay taken.
 */
function ExtraRefund({ booking, onChange }: Props) {
  const { t, formatMoney } = useI18n();
  const most = booking.refundable ?? 0;
  const [amount, setAmount] = useState(String(most));
  const [reason, setReason] = useState('');
  const [checked, setChecked] = useState<Record<string, string>>({});
  const [open, setOpen] = useState(false);
  const refunding = useChange(
    () => api.refundPayment(booking, { amount: Number(amount), reason }).finally(() => setOpen(false)),
    (next: StaffBooking) => {
      toast.success(t('refundAdmin.made'));
      onChange(next);
    },
  );
  const errors = { ...refunding.errors as Record<string, string>, ...checked };
  return (
    <Panel title={t('refundAdmin.extra')} className="print:hidden">
      <form
        noValidate
        className="grid gap-4 p-5"
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          const isAmount = /^\d+$/.test(amount.trim()) && Number(amount) > 0 && Number(amount) <= most;
          const problems = {
            ...(!isAmount && { amount: 'refundAmount' }),
            ...(reason.trim().length < 5 && { reason: 'reason' }),
          };
          setChecked(problems);
          if (!Object.keys(problems).length) setOpen(true);
        }}
      >
        <p>{t('refundAdmin.extraText')}</p>
        <Field
          label={t('refundAdmin.amount')}
          hint={t('refundAdmin.most', { amount: formatMoney(most) })}
          inputMode="numeric"
          autoComplete="off"
          value={amount}
          error={errors.amount}
          onChange={(event: Change) => setAmount(event.target.value)}
        />
        <Field
          label={t('agency.reason')}
          maxLength={500}
          value={reason}
          error={errors.reason}
          onChange={(event: Change) => setReason(event.target.value)}
        />
        <Problem error={refunding.error} />
        <button type="submit" className="button button-quiet" disabled={refunding.busy}>
          {t('refundAdmin.extra')}
        </button>
      </form>
      <ConfirmDialog
        open={open}
        onClose={() => setOpen(false)}
        title={t('refundAdmin.extraTitle', { amount: formatMoney(Number(amount) || 0) })}
        confirmLabel={t('refundAdmin.extraYes')}
        cancelLabel={t('agency.close')}
        busy={refunding.busy}
        onConfirm={() => refunding.run()}
      >
        <p>{t('refundAdmin.extraConfirm', { name: booking.contact.name })}</p>
      </ConfirmDialog>
    </Panel>
  );
}

function Details({ booking, onChange }: Props) {
  const {
    t, formatMoney, formatDateTime, seatMessage,
  } = useI18n();
  const base = useStaffBase();
  const isAdmin = useIsAdmin();
  const { trip, contact, status } = booking;
  const route = t('trip.route', { from: trip.from.name, to: trip.to.name });
  const isOpen = holdsSeats(status) && !booking.travelled;
  const names = booking.passengers?.map(({ seat, name, idNumber }) =>
    `${seat} – ${name}${idNumber ? ` (${t('passengerId.short', { id: idNumber })})` : ''}`).join(', ');
  const fields = [
    [t('booking.passenger'), contact.name],
    [t('account.phone'), contact.phone],
    [t('account.email'), contact.email || t('agency.none')],
    ...(isAdmin ? [[t('trip.agency'), trip.agency.name]] : []),
    [t('agency.trip'), (
      <Link key="trip" className="link" to={`${base}/trips/${trip.id}`}>{route}</Link>
    )],
    [t('trip.departure'), formatDateTime(trip.departure)],
    [t('seat.label', { count: booking.seats.length }), names || seatMessage('seat.list', booking.seats)],
    [t('price.total'), formatMoney(booking.total)],
    [t('agency.source'), t(`agencySource.${booking.source}`)],
    ...(status === 'reserved' && booking.paymentDeadline
      ? [[t('agency.deadline'), formatDateTime(booking.paymentDeadline)]] : []),
    ...(booking.method && booking.paidAt ? [[
      t('ticket.payment'),
      `${t(`paymentMethod.${booking.method}`)} · ${formatDateTime(booking.paidAt)}`,
    ]] : []),
  ] as [string, React.ReactNode][];
  return (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <Panel title={t('trip.summary')} action={<StatusTag status={status} />} className="lg:col-span-2">
        <dl className="grid gap-4 p-5 sm:grid-cols-2">
          {fields.map(([name, value]) => (
            <div key={name} className="min-w-0">
              <dt className="text-sm text-ink-soft">{name}</dt>
              <dd className="font-semibold break-words">{value}</dd>
            </div>
          ))}
        </dl>
      </Panel>
      {booking.refunds.length > 0 && <Refunds booking={booking} onChange={onChange} />}
      {isOpen && <Ticket booking={booking} />}
      {isOpen && status === 'reserved' && <TakeCash booking={booking} onChange={onChange} />}
      {isOpen && <Cancel booking={booking} onChange={onChange} />}
      {isAdmin && !isOpen && (booking.refundable ?? 0) > 0 && booking.paymentId && (
        <ExtraRefund key={booking.refundable} booking={booking} onChange={onChange} />
      )}
      {isOpen && <EditPeople booking={booking} onChange={onChange} />}
      {booking.history.length > 0 && (
        <Panel title={t('agency.changes')} className="lg:col-span-2 print:hidden">
          <ul className="divide-y divide-line">
            {booking.history.map((entry) => (
              <li key={`${entry.at}-${entry.status}`} className="px-5 py-3">
                <p className="font-medium">{t(`bookingEvent.${entry.status}`)}</p>
                <p className="text-sm text-ink-soft">
                  {formatDateTime(entry.at)}
                  {entry.byYou && ` · ${t('reservations.byYou')}`}
                  {entry.reason && ` · ${entry.reason}`}
                </p>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </div>
  );
}

export function StaffReservation() {
  const { t } = useI18n();
  const { reference = '' } = useParams();
  const base = useBookingsPath();
  const isAdmin = useIsAdmin();
  return (
    <>
      <PageHeading title={t('booking.pageTitle', { reference })}>
        <Link className="button button-quiet print:hidden" to={base}>
          {t(isAdmin ? 'admin.allBookings' : 'agency.allReservations')}
        </Link>
      </PageHeading>
      <Loaded
        key={reference}
        id={`reservation-${reference}`}
        load={() => api.getReservation(reference)}
        live={bookingUpdates}
      >
        {(booking: StaffBooking, { setData }) => (booking.reference === reference
          ? <Details key={booking.status} booking={booking} onChange={setData} />
          // Notifications link by ID. The heading and address show the reference people know.
          : <Navigate to={`${base}/${booking.reference}`} replace />)}
      </Loaded>
    </>
  );
}
