// Used by several of the staff pages that work with the backend.
import { useState, type ReactNode } from 'react';
import type { FieldErrors, FieldValues, Path, UseFormRegister } from 'react-hook-form';
import { Link, useLocation } from 'react-router';
import { toast } from 'sonner';
import { Tag } from '../../components/common/Tag.tsx';
import { ConfirmDialog } from '../../components/modals/ConfirmDialog.tsx';
import { ErrorAlert, Field } from '../../components/ui.jsx';
import { useAction } from '../../hooks.js';
import { useI18n } from '../../state/language.tsx';
import {
  SEAT_CLASSES, type FareForm, type SeatClass, type StaffTrip, type TripStatus,
} from '../../types/operations.ts';
import { useStaffBase } from '../agency/shared.jsx';
import { useCompanyName } from './CompanySelect.tsx';

/** Administrators use some staff pages too, for every company. */
export const useIsAdmin = () => useLocation().pathname.startsWith('/admin');

export function useBookingsPath() {
  const base = useStaffBase();
  return `${base}/${useIsAdmin() ? 'bookings' : 'reservations'}`;
}

export const smallButton = 'button min-h-10 py-1.5 text-sm';
export const rowStyle = 'grid gap-3 px-5 py-4 md:flex md:items-center md:justify-between';

/** For inputs outside React Hook Form. */
export type Change = { target: { value: string } };

const tripTones: Record<TripStatus, 'good' | 'waiting' | 'quiet' | 'bad'> = {
  scheduled: 'good',
  delayed: 'waiting',
  boarding: 'waiting',
  departed: 'good',
  in_transit: 'good',
  completed: 'quiet',
  cancelled: 'bad',
};

export function TripStatusTag({ status }: { status: TripStatus }) {
  const { t } = useI18n();
  return <Tag tone={tripTones[status]}>{t(`tripStatus.${status}`)}</Tag>;
}

export function StaffTripRows({ trips, empty }: { trips: StaffTrip[]; empty: string }) {
  const { t, formatDateTime } = useI18n();
  const base = useStaffBase();
  const companyName = useCompanyName(useIsAdmin());
  if (!trips.length) return <p className="p-5 text-ink-soft">{empty}</p>;
  return (
    <ul className="divide-y divide-line">
      {trips.map((trip) => {
        const time = formatDateTime(trip.departure);
        return (
          <li key={trip.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-2 font-semibold">
                <span className="break-words">{trip.name}</span>
                <TripStatusTag status={trip.status} />
              </p>
              <p className="text-sm text-ink-soft">
                {[companyName(trip.companyId), time].filter(Boolean).join(' · ')}
                {trip.delayMinutes > 0 && ` · ${t('tripAdmin.expectedAt', { date: formatDateTime(trip.expected) })}`}
                {' · '}{trip.plate}
                {trip.booked !== null && trip.sellable !== null
                  && ` · ${t('tripAdmin.seatsSold', { booked: trip.booked, total: trip.sellable })}`}
              </p>
            </div>
            <Link
              className="button button-quiet min-h-10 py-1.5"
              to={`${base}/trips/${trip.id}`}
              aria-label={t('agency.openListLabel', { route: trip.name, time })}
            >
              {t('agency.passengerList')}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** A button that asks first, for removing things. */
export function RemoveButton({
  name, text, onRemove, done,
}: {
  name: string;
  /** What removing means. */
  text: string;
  onRemove: () => Promise<void>;
  /** Said once it is removed. */
  done: string;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const removing = useAction(async () => {
    await onRemove();
    toast.success(done);
  });
  return (
    <>
      <button
        type="button"
        className={`${smallButton} button-soft`}
        aria-label={t('stations.removeLabel', { name })}
        onClick={() => {
          removing.clearError();
          setOpen(true);
        }}
      >
        {t('documents.remove')}
      </button>
      <ConfirmDialog
        open={open}
        onClose={() => setOpen(false)}
        title={t('stations.confirmRemove', { name })}
        confirmLabel={t('documents.yesRemove')}
        cancelLabel={t('common.keep')}
        busy={removing.busy}
        error={removing.error && <ErrorAlert error={removing.error} title={t('agency.changeFailed')} />}
        onConfirm={() => removing.run()}
      >
        <p>{text}</p>
      </ConfirmDialog>
    </>
  );
}

/** One price for each class of seat the bus sells. */
export function FareInputs({
  classes, field,
}: {
  classes: readonly SeatClass[];
  field: (seatClass: SeatClass) => Record<string, unknown>;
}) {
  const { t } = useI18n();
  return SEAT_CLASSES.filter((seatClass) => classes.includes(seatClass)).map((seatClass) => (
    <Field
      key={seatClass}
      label={t('scheduleAdmin.fare', { class: t(`seatClass.${seatClass}`) })}
      inputMode="numeric"
      autoComplete="off"
      {...field(seatClass)}
    />
  ));
}

/** The same, inside a React Hook Form. */
export function FormFares<T extends FieldValues & { fares: FareForm }>({
  classes, register, errors,
}: {
  classes: readonly SeatClass[];
  register: UseFormRegister<T>;
  errors: FieldErrors<T>;
}) {
  const messages = errors.fares as Partial<Record<SeatClass, { message?: string }>> | undefined;
  return (
    <FareInputs
      classes={classes}
      field={(seatClass) => ({
        ...register(`fares.${seatClass}` as Path<T>), error: messages?.[seatClass]?.message,
      })}
    />
  );
}

export function FormButtons({ busy, onClose, children }: {
  busy: boolean; onClose: () => void; children?: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <div className="flex flex-wrap gap-3">
      <button type="submit" className="button" disabled={busy}>{children ?? t('agency.save')}</button>
      <button type="button" className="button button-quiet" onClick={onClose}>{t('agency.close')}</button>
    </div>
  );
}

export const formStyle = 'grid gap-4 border-b border-line bg-canvas p-5';
