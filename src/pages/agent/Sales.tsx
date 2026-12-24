// What the agent sold on one day: totals for handing over the cash, and every payment they took.
// Operator staff see the whole company's day here.
import { Download, Printer } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { api } from '../../api/index.js';
import { Field, LoadError, Loading } from '../../components/ui.jsx';
import { formatTime, isValidDate, localDate } from '../../domain/time.ts';
import { useLoad } from '../../hooks.js';
import { saveFile, toCsv } from '../../services/download.ts';
import { useI18n } from '../../state/language.tsx';
import type { SalesDay } from '../../types/agent.ts';
import { PageHeading, Panel, useStaffBase } from '../agency/shared.jsx';
import { SalesCards } from './Overview.tsx';

function Transactions({ sales }: { sales: SalesDay }) {
  const { t, formatMoney } = useI18n();
  const { transactions } = sales;
  const base = useStaffBase();

  function download() {
    const headings = [
      t('sales.time'), t('booking.reference'), t('booking.passenger'), t('agency.trip'),
      t('sales.seatCount'), t('ticket.payment'), t('agency.receipt'), t('sales.amountXaf'),
    ];
    const rows = transactions.map((sale) => [
      formatTime(sale.at), sale.reference, sale.passenger,
      t('trip.route', { from: sale.from, to: sale.to }), sale.seats,
      t(`paymentMethod.${sale.method}`), sale.receipt, sale.amount,
    ]);
    const total = ['', '', '', '', '', '', t('sales.total'), sales.total];
    saveFile(toCsv([headings, ...rows, total]), `transpohub-sales-${sales.date}.csv`);
  }

  return (
    <Panel
      title={t('sales.transactions', { count: transactions.length })}
      action={transactions.length > 0 && (
        <div className="flex flex-wrap gap-2 print:hidden">
          <button type="button" className="button button-quiet min-h-10 py-1.5" onClick={download}>
            <Download size={18} aria-hidden="true" />
            {t('analytics.download')}
          </button>
          <button type="button" className="button button-quiet min-h-10 py-1.5" onClick={() => window.print()}>
            <Printer size={18} aria-hidden="true" />
            {t('booking.print')}
          </button>
        </div>
      )}
    >
      {transactions.length === 0
        ? <p className="p-5 text-ink-soft">{t('sales.none')}</p>
        : (
          <>
            <ul className="divide-y divide-line">
              {transactions.map((sale) => (
                <li key={sale.receipt} className="flex break-inside-avoid flex-wrap items-center justify-between gap-3 px-5 py-3">
                  <div className="min-w-0">
                    <p className="font-semibold break-words">
                      <Link className="link reference" to={`${base}/reservations/${sale.reference}`}>
                        {sale.reference}
                      </Link>
                      {' '}{sale.passenger}
                    </p>
                    <p className="text-sm text-ink-soft">
                      {formatTime(sale.at)}
                      {' · '}{t('trip.route', { from: sale.from, to: sale.to })}
                      {' · '}{t('sales.seatsSold', { count: sale.seats })}
                      {' · '}{t(`paymentMethod.${sale.method}`)}
                      {' · '}{sale.receipt}
                    </p>
                  </div>
                  <p className="font-semibold tabular-nums">{formatMoney(sale.amount)}</p>
                </li>
              ))}
            </ul>
            <p className="flex justify-between gap-3 border-t border-line px-5 py-3 font-semibold">
              {t('sales.total')}
              <span className="tabular-nums">{formatMoney(sales.total)}</span>
            </p>
          </>
        )}
    </Panel>
  );
}

export function Sales() {
  const { t } = useI18n();
  const today = localDate();
  const [date, setDate] = useState(today);
  const valid = isValidDate(date) && date <= today;
  const sales = useLoad(valid ? `sales-${date}` : null, () => api.getAgentSales!(date), {
    refresh: true,
  }) as {
    data: SalesDay | undefined;
    loading: boolean;
    error: { code?: string; message?: string } | null;
    reload: () => void;
  };
  return (
    <>
      <PageHeading title={t('sales.title')} />
      {useStaffBase() === '/operator' && <p className="mb-5 text-ink-soft">{t('sales.companyWide')}</p>}
      <div className="mb-6 max-w-xs print:hidden">
        <Field
          label={t('sales.day')}
          type="date"
          max={today}
          value={date}
          error={valid ? '' : 'date'}
          onChange={(event: { target: { value: string } }) => setDate(event.target.value)}
        />
      </div>
      {valid && sales.loading && <Loading />}
      {valid && sales.error && <LoadError error={sales.error} onRetry={sales.reload} />}
      {valid && sales.data && (
        <>
          <SalesCards sales={sales.data} />
          <Transactions sales={sales.data} />
        </>
      )}
    </>
  );
}
