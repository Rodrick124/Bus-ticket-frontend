// Payments: every company's for administrators, and their own for operators. The backend searches and sends one page at a time.
import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { api } from '../../api/index.js';
import { Field, Pagination } from '../../components/ui.jsx';
import { bookingUpdates } from '../../domain/liveUpdates.ts';
import { isValidDate } from '../../domain/time.ts';
import { useAction } from '../../hooks.js';
import { useI18n } from '../../state/language.tsx';
import {
  ADMIN_PAYMENT_STATES, type AdminPayment, type Page, type PaymentSearch,
} from '../../types/admin.ts';
import {
  Loaded, PageHeading, Panel, Problem, Select,
} from '../agency/shared.jsx';
import { CompanySelect } from '../live/CompanySelect.tsx';
import {
  rowStyle, smallButton, useBookingsPath, useIsAdmin, type Change,
} from '../live/shared.tsx';
import { PaymentStateTag } from './common.tsx';

const METHODS = ['mtn', 'orange', 'card', 'cash'] as const;

function readSearch(params: URLSearchParams): PaymentSearch {
  const pick = <T extends string>(name: string, allowed: readonly T[]) =>
    allowed.find((value) => value === params.get(name)) ?? '';
  const day = (name: string) => (isValidDate(params.get(name)) ? params.get(name)! : '');
  return {
    reference: params.get('reference') ?? '',
    state: pick('state', ADMIN_PAYMENT_STATES),
    method: pick('method', METHODS),
    company: params.get('company') ?? '',
    from: day('from'),
    to: day('to'),
    page: Math.max(1, Math.trunc(Number(params.get('page'))) || 1),
  };
}

function Payment({ payment, onChecked }: { payment: AdminPayment; onChecked: () => Promise<void> }) {
  const { t, formatMoney, formatDateTime } = useI18n();
  const { booking } = payment;
  const isAdmin = useIsAdmin();
  const bookings = useBookingsPath();
  const checking = useAction(async () => {
    const state = await api.checkPayment(payment.id);
    toast.success(t('paymentAdmin.checked', { state: t(`adminPayment.${state}`) }));
    await onChecked();
  });
  return (
    <li className={rowStyle}>
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-2 font-semibold">
          <span className="reference">{payment.reference}</span>
          <PaymentStateTag state={payment.state} t={t} />
        </p>
        <p className="text-sm break-words text-ink-soft">
          {[
            formatDateTime(payment.createdAt), isAdmin && booking.company,
            t(`paymentMethod.${payment.method}`), payment.phone,
          ].filter(Boolean).join(' · ')}
        </p>
        {booking.reference && (
          <p className="text-sm">
            <Link className="link reference" to={`${bookings}/${booking.reference}`}>{booking.reference}</Link>
            {' '}{booking.customer}
          </p>
        )}
        {payment.isLate && <p className="text-sm font-semibold">{t('paymentAdmin.late')}</p>}
        {payment.failure && <p className="text-sm break-words">{payment.failure}</p>}
        <Problem error={checking.error} />
      </div>
      <div className="flex flex-wrap items-center gap-4 md:justify-end">
        <span className="font-semibold tabular-nums">{formatMoney(payment.amount)}</span>
        {payment.state === 'pending' && (
          <button
            type="button"
            className={`${smallButton} button-quiet`}
            disabled={checking.busy}
            aria-label={`${t('paymentAdmin.check')}, ${payment.reference}`}
            onClick={() => checking.run()}
          >
            {t('paymentAdmin.check')}
          </button>
        )}
      </div>
    </li>
  );
}

export function PaymentsPage() {
  const { t } = useI18n();
  const isAdmin = useIsAdmin();
  const [params, setParams] = useSearchParams();
  const search = readSearch(params);
  const [reference, setReference] = useState(search.reference);
  // Any change but another page starts from the first page again.
  const change = (next: Partial<PaymentSearch>) => setParams(
    Object.entries({ ...search, page: 1, ...next })
      .filter(([name, value]) => value && !(name === 'page' && value === 1))
      .map(([name, value]): [string, string] => [name, String(value)]),
    { replace: true },
  );
  return (
    <>
      <PageHeading title={t('account.payments')} />
      {!isAdmin && <p className="mb-5 max-w-2xl text-ink-soft">{t('paymentAdmin.own')}</p>}
      <div className="mb-5 grid items-end gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <form
          role="search"
          className="flex items-end gap-2"
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            change({ reference: reference.trim() });
          }}
        >
          <Field
            className="min-w-0 flex-1"
            type="search"
            label={t('paymentAdmin.reference')}
            value={reference}
            onChange={(event: Change) => setReference(event.target.value)}
          />
          <button type="submit" className="button">{t('operatorAdmin.find')}</button>
        </form>
        {isAdmin && <CompanySelect value={search.company} onChange={(company) => change({ company })} />}
        <Select
          label={t('agency.filterStatus')}
          empty={t('agency.allStatuses')}
          options={ADMIN_PAYMENT_STATES.map((id) => [id, t(`adminPayment.${id}`)])}
          value={search.state}
          onChange={(event: Change) => change({ state: event.target.value as PaymentSearch['state'] })}
        />
        <Select
          label={t('paymentAdmin.method')}
          empty={t('paymentAdmin.allMethods')}
          options={METHODS.map((id) => [id, t(`paymentMethod.${id}`)])}
          value={search.method}
          onChange={(event: Change) => change({ method: event.target.value as PaymentSearch['method'] })}
        />
        <Field label={t('paymentAdmin.from')} type="date" max={search.to || undefined} value={search.from} onChange={(event: Change) => change({ from: event.target.value })} />
        <Field label={t('paymentAdmin.to')} type="date" min={search.from || undefined} value={search.to} onChange={(event: Change) => change({ to: event.target.value })} />
      </div>
      <Loaded
        key={params.toString()}
        id={`payments-${params}`}
        load={() => api.searchPayments(search)}
        live={bookingUpdates}
      >
        {({ items, total, pageCount }: Page<AdminPayment>, { setData }) => (
          <>
            <Panel title={t('sales.transactions', { count: total })}>
              {items.length === 0 && <p className="p-5 text-ink-soft">{t('paymentAdmin.none')}</p>}
              <ul className="divide-y divide-line">
                {items.map((payment) => (
                  <Payment
                    key={payment.id}
                    payment={payment}
                    onChecked={async () => setData(await api.searchPayments(search))}
                  />
                ))}
              </ul>
            </Panel>
            {pageCount > 1 && (
              <Pagination
                page={Math.min(search.page, pageCount)}
                pageCount={pageCount}
                onChange={(page: number) => change({ page })}
              />
            )}
          </>
        )}
      </Loaded>
    </>
  );
}
