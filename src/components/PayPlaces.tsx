import { MapPin, Phone } from 'lucide-react';
import { api } from '../api/index.js';
import { useLoad } from '../hooks.js';
import { useI18n } from '../state/language.tsx';
import type { Booking, Office } from '../types/domain.ts';

/** How to pay an unpaid booking at the counter: until when, how much, which number to give, and where. */
export function PayPlaces({ booking }: { booking: Booking }) {
  const { t, formatMoney, formatDateTime } = useI18n();
  const { trip, reference, total, paymentDeadline } = booking;
  const { agency, from } = trip;
  const { data, loading } = useLoad(
    `offices-${agency.id}-${from.id}`, () => api.listOffices(agency.id, from.id),
  );
  const offices = data as Office[] | undefined;
  const facts = [
    ...(paymentDeadline ? [{ label: t('booking.payBefore'), value: formatDateTime(paymentDeadline) }] : []),
    { label: t('booking.amountToPay'), value: formatMoney(total) },
    { label: t('booking.reference'), value: reference, style: 'reference' },
  ];
  return (
    <section className="card mt-6 p-5 sm:p-8" aria-labelledby="where-to-pay">
      <h2 id="where-to-pay" className="text-xl">{t('booking.whereToPay')}</h2>
      <p className="mt-1 text-ink-soft">{t('booking.whereToPayText', { agency: agency.name })}</p>
      <dl className="mt-5 grid gap-x-6 gap-y-3 sm:grid-cols-3">
        {facts.map(({ label, value, style = '' }) => (
          <div key={label} className="min-w-0">
            <dt className="text-sm text-ink-soft">{label}</dt>
            <dd className={`font-semibold break-words tabular-nums ${style}`}>{value}</dd>
          </div>
        ))}
      </dl>
      <div role="status" className="mt-5">
        {loading && <p className="text-ink-soft">{t('booking.officesLoading')}</p>}
        {/* The rest of the page still works when the list doesn't load, so it only names the city. */}
        {!loading && !offices?.length && (
          <p>{t('booking.noOffices', { agency: agency.name, place: trip.boarding?.name ?? from.name })}</p>
        )}
      </div>
      {Boolean(offices?.length) && (
        <ul className="grid gap-4 sm:grid-cols-2">
          {offices!.map(({ id, name, city, address, phone }) => (
            <li key={id} className="flex min-w-0 gap-3 rounded-xl bg-canvas p-4">
              <MapPin size={18} className="mt-1 flex-none text-brand-deep" aria-hidden="true" />
              <div className="min-w-0">
                <p className="font-semibold break-words">{name}</p>
                <p className="text-sm break-words text-ink-soft">{[address, city].filter(Boolean).join(', ')}</p>
                {phone && (
                  <a
                    className="link mt-1 inline-flex min-h-9 items-center gap-2"
                    href={`tel:${phone}`}
                    aria-label={`${t('booking.callOffice', { name })} ${phone}`}
                  >
                    <Phone size={16} aria-hidden="true" />
                    {phone}
                  </a>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
