// The refunds of every company, starting with those that someone still has to pay out.
import { Link, useSearchParams } from 'react-router';
import { api } from '../../api/index.js';
import { Field, Pagination } from '../../components/ui.jsx';
import { bookingUpdates } from '../../domain/liveUpdates.ts';
import { useLoad } from '../../hooks.js';
import { useI18n } from '../../state/language.tsx';
import {
  REFUND_VIEWS, type AdminRefund, type Page, type RefundSearch,
} from '../../types/admin.ts';
import { Loaded, PageHeading, Panel } from '../agency/shared.jsx';
import { CompanySelect } from '../live/CompanySelect.tsx';
import { RefundActions } from '../live/RefundActions.tsx';
import { rowStyle, type Change } from '../live/shared.tsx';

function Refund({ refund, onDone }: { refund: AdminRefund; onDone: () => Promise<void> }) {
  const { t, formatMoney, formatDateTime } = useI18n();
  const { booking } = refund;
  return (
    <li className={rowStyle}>
      <div className="min-w-0">
        <p className="font-semibold">
          <span className="tabular-nums">{formatMoney(refund.amount)}</span>
          {booking.customer && ` · ${booking.customer}`}
        </p>
        <p className="text-sm break-words text-ink-soft">
          {[
            formatDateTime(refund.createdAt), booking.company,
            t(`paymentMethod.${refund.method}`), t(`refundReason.${refund.reason}`),
          ].filter(Boolean).join(' · ')}
        </p>
        <p className="text-sm">
          {booking.reference && (
            <>
              <Link className="link reference" to={`/admin/bookings/${booking.reference}`}>{booking.reference}</Link>
              {' · '}
            </>
          )}
          {refund.state === 'payout' && !refund.inCash
            ? t('refundAdmin.payoutOnline') : t(`refundState.${refund.state}`)}
        </p>
        {refund.failure && <p className="text-sm break-words">{refund.failure}</p>}
      </div>
      <RefundActions refund={refund} customer={booking.customer} name={refund.reference} onDone={onDone} />
    </li>
  );
}

export function AdminRefunds() {
  const { t } = useI18n();
  const [params, setParams] = useSearchParams();
  const search: RefundSearch = {
    state: REFUND_VIEWS.find((view) => view === params.get('state')) ?? 'payout',
    company: params.get('company') ?? '',
    page: Math.max(1, Math.trunc(Number(params.get('page'))) || 1),
  };
  const failed = useLoad('failed-refunds', api.countFailedRefunds, { refresh: true }) as {
    data?: number; reload: () => void;
  };
  const change = (next: Partial<RefundSearch>) => {
    const { state, company, page } = { ...search, page: 1, ...next };
    setParams({
      ...(state !== 'payout' && { state }), ...(company && { company }),
      ...(page > 1 && { page: String(page) }),
    }, { replace: true });
  };
  return (
    <>
      <PageHeading title={t('reservations.refunds')} />
      <p className="mb-5 max-w-2xl text-ink-soft">{t('refundAdmin.intro')}</p>
      {Boolean(failed.data) && search.state !== 'failed' && (
        <p className="mb-5 rounded-2xl bg-accent-pale p-4">
          {t('refundAdmin.failed', { count: failed.data })}{' '}
          <button type="button" className="link font-semibold" onClick={() => change({ state: 'failed' })}>
            {t('operatorAdmin.review')}
          </button>
        </p>
      )}
      <div className="mb-5 grid max-w-2xl gap-4 sm:grid-cols-2">
        <Field
          as="select"
          label={t('admin.show')}
          value={search.state}
          onChange={(event: Change) => change({ state: event.target.value as RefundSearch['state'] })}
        >
          {REFUND_VIEWS.map((id) => <option key={id} value={id}>{t(`refundView.${id}`)}</option>)}
        </Field>
        <CompanySelect value={search.company} onChange={(company) => change({ company })} />
      </div>
      <Loaded
        key={params.toString()}
        id={`admin-refunds-${params}`}
        load={() => api.searchRefunds(search)}
        live={bookingUpdates}
      >
        {({ items, total, pageCount }: Page<AdminRefund>, { setData }) => (
          <>
            <Panel title={t('refundAdmin.count', { count: total })}>
              {items.length === 0 && <p className="p-5 text-ink-soft">{t('refundAdmin.none')}</p>}
              <ul className="divide-y divide-line">
                {items.map((refund) => (
                  <Refund
                    key={refund.id}
                    refund={refund}
                    onDone={async () => {
                      setData(await api.searchRefunds(search));
                      failed.reload();
                    }}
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
