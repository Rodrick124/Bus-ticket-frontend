import { useState } from 'react';
import { api } from '../../api/index.js';
import { Field } from '../../components/ui.jsx';
import { localDate } from '../../domain/time.js';
import { useI18n } from '../../state/language.jsx';
import {
  Loaded, PageHeading, Panel, Problem, Select, useChange,
} from '../agency/shared.jsx';

function Agency({
  row, name, monthName, onSaved,
}) {
  const { t, formatMoney } = useI18n();
  const [receipt, setReceipt] = useState('');
  const saving = useChange(() => api.markFeeReceived({
    agencyId: row.agencyId, month: row.month, amount: row.outstanding, receipt,
  }), () => {
    setReceipt('');
    onSaved();
  });
  return (
    <li className="px-5 py-4">
      <p className="font-semibold break-words">{name}</p>
      <dl className="mt-1 flex flex-wrap gap-x-6 gap-y-1 text-sm tabular-nums">
        {['owed', 'received', 'outstanding'].map((key) => (
          <div key={key} className="flex gap-2">
            <dt className="text-ink-soft">{t(`fee.${key}`)}</dt>
            <dd className="font-semibold">{formatMoney(row[key])}</dd>
          </div>
        ))}
      </dl>
      {/* A refund after the fee was received leaves the agency in credit. */}
      {row.outstanding < 0 && <p className="mt-2 text-sm font-semibold">{t('fee.credit')}</p>}
      {row.outstanding > 0 && (
        <form
          noValidate
          className="mt-3 flex flex-wrap items-end gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            saving.run();
          }}
        >
          <Field
            className="w-full sm:w-64"
            label={t('fee.receiptLabel', { name, month: monthName })}
            autoComplete="off"
            value={receipt}
            error={saving.errors.receipt}
            onChange={(event) => setReceipt(event.target.value)}
          />
          <button type="submit" className="button button-quiet" disabled={saving.busy}>
            {t('fee.markReceived')}
          </button>
        </form>
      )}
      <Problem error={saving.error} />
    </li>
  );
}

function Ledger({ rows, agencies, onSaved }) {
  const { t, formatMoney, formatMonth } = useI18n();
  const thisMonth = localDate().slice(0, 7);
  const [month, setMonth] = useState(thisMonth);
  const months = [...new Set([thisMonth, ...rows.map((row) => row.month)])].sort().reverse();
  const nameOfMonth = (value) => formatMonth(`${value}-15T12:00:00Z`);
  const shown = rows.filter((row) => row.month === month);
  const unpaid = rows.reduce((sum, row) => sum + row.outstanding, 0);
  return (
    <>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <Select
          className="w-full sm:w-56"
          label={t('fee.month')}
          empty={t('agency.choose')}
          options={months.map((value) => [value, nameOfMonth(value)])}
          value={month}
          onChange={(event) => setMonth(event.target.value)}
        />
        <p className="card px-4 py-3">
          {t('fee.allOutstanding')}{' '}
          <strong className="tabular-nums">{formatMoney(unpaid)}</strong>
        </p>
      </div>
      <Panel title={month ? nameOfMonth(month) : t('fee.month')}>
        {shown.length === 0 && <p className="p-5 text-ink-soft">{t('fee.none')}</p>}
        <ul className="divide-y divide-line">
          {shown.map((row) => (
            <Agency
              key={`${row.month}-${row.agencyId}`}
              row={row}
              name={agencies.find((item) => item.id === row.agencyId)?.name ?? row.agencyId}
              monthName={nameOfMonth(row.month)}
              onSaved={onSaved}
            />
          ))}
        </ul>
      </Panel>
    </>
  );
}

export function AdminFees() {
  const { t } = useI18n();
  return (
    <>
      <PageHeading title={t('fee.title')} />
      <p className="mb-5 text-ink-soft">{t('fee.rule')}</p>
      <Loaded id="admin-fees" load={api.getFees}>
        {(data, result) => (
          <Ledger {...data} onSaved={async () => result.setData(await api.getFees())} />
        )}
      </Loaded>
    </>
  );
}
