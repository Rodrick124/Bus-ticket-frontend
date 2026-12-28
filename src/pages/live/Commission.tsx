// What the company owes the platform: the balance, every movement, and what it has paid.
import {
  Banknote, Download, Percent, Undo2, Wallet,
} from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { api } from '../../api/index.js';
import { StatCards } from '../../components/common/StatCards.tsx';
import { Tag } from '../../components/common/Tag.tsx';
import { Field, Pagination } from '../../components/ui.jsx';
import { addDays, localDate } from '../../domain/time.ts';
import { usePaging } from '../../hooks.js';
import { saveFile, toCsv } from '../../services/download.ts';
import { useI18n } from '../../state/language.tsx';
import {
  SETTLEMENT_METHODS, type OwnCommission, type SettlementMethod, type SettlementStatus,
  type SettlementView, type Statement,
} from '../../types/finance.ts';
import {
  Loaded, PageHeading, Panel, Problem, useChange,
} from '../agency/shared.jsx';
import { FormButtons, formStyle, type Change } from './shared.tsx';

const PAGE_SIZE = 20;
const tones: Record<SettlementStatus, 'good' | 'waiting' | 'bad'> = {
  submitted: 'waiting', confirmed: 'good', rejected: 'bad',
};

/** One payment of commission. `children` are the buttons an administrator gets. */
export function SettlementRow({ item, company, children }: {
  item: SettlementView; company?: string; children?: React.ReactNode;
}) {
  const { t, formatMoney, formatShortDay } = useI18n();
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-2 font-semibold">
          <span className="tabular-nums">{formatMoney(item.amount)}</span>
          {company && <span className="break-words">{company}</span>}
          <Tag tone={tones[item.status]}>{t(`settlementStatus.${item.status}`)}</Tag>
        </p>
        <p className="text-sm break-words text-ink-soft">
          {[item.reference, t(`settlementMethod.${item.method}`), item.externalReference, formatShortDay(item.paidAt)].join(' · ')}
        </p>
        {item.rejectionReason && (
          <p className="text-sm">{t('payAccount.reason', { reason: item.rejectionReason })}</p>
        )}
      </div>
      {children}
    </div>
  );
}

function PaidForm({ outstanding, onSaved, onClose }: {
  outstanding: number; onSaved: () => void; onClose: () => void;
}) {
  const { t } = useI18n();
  const today = localDate();
  const [amount, setAmount] = useState(outstanding > 0 ? String(outstanding) : '');
  const [method, setMethod] = useState<SettlementMethod>('bank_transfer');
  const [receipt, setReceipt] = useState('');
  const [paidOn, setPaidOn] = useState(today);
  const [problems, setProblems] = useState<Record<string, string>>({});
  const saving = useChange(
    () => api.submitSettlement({ amount: amount.trim(), method, receipt, paidOn }),
    () => {
      toast.success(t('commission.declared'));
      onSaved();
    },
  );
  const errors: Record<string, string | undefined> = { ...saving.errors, ...problems };
  function submit() {
    const found: Record<string, string> = {};
    if (!/^[1-9]\d*$/.test(amount.trim())) found.amount = 'wholeAmount';
    if (receipt.trim().length < 3) found.receipt = 'transferReference';
    if (!paidOn || paidOn > today) found.paidOn = 'paidOn';
    setProblems(found);
    if (Object.keys(found).length === 0) saving.run();
  }
  return (
    <form
      noValidate
      className={formStyle}
      aria-label={t('commission.declare')}
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('commission.amount')} inputMode="numeric" autoComplete="off" value={amount} error={errors.amount} onChange={(event: Change) => setAmount(event.target.value)} />
        <Field as="select" label={t('commission.method')} value={method} onChange={(event: Change) => setMethod(event.target.value as SettlementMethod)}>
          {SETTLEMENT_METHODS.map((id) => <option key={id} value={id}>{t(`settlementMethod.${id}`)}</option>)}
        </Field>
        <Field label={t('commission.receipt')} autoComplete="off" maxLength={100} value={receipt} error={errors.receipt} onChange={(event: Change) => setReceipt(event.target.value)} />
        <Field label={t('commission.paidOn')} type="date" max={today} value={paidOn} error={errors.paidOn} onChange={(event: Change) => setPaidOn(event.target.value)} />
      </div>
      <Problem error={saving.error} />
      <FormButtons busy={saving.busy} onClose={onClose}>{t('commission.send')}</FormButtons>
    </form>
  );
}

function Balance({ data, reload }: { data: OwnCommission; reload: () => void }) {
  const { t, formatMoney, formatNumber } = useI18n();
  const [paying, setPaying] = useState(false);
  return (
    <>
      <p className="mb-5 max-w-2xl text-ink-soft">{t(data.includeCash ? 'commission.introCash' : 'commission.intro', { rate: formatNumber(data.rate) })}</p>
      <StatCards
        stats={[
          { key: 'outstanding', label: t('commission.outstanding'), value: formatMoney(data.outstanding), icon: Wallet },
          { key: 'charged', label: t('commission.charged'), value: formatMoney(data.charged), icon: Percent },
          { key: 'back', label: t('commission.adjusted'), value: formatMoney(data.refundAdjustments + data.otherAdjustments), icon: Undo2 },
          { key: 'settled', label: t('commission.settled'), value: formatMoney(data.settled), icon: Banknote },
        ]}
      />
      {data.outstanding < 0 && <p className="mb-5 rounded-xl bg-brand-pale p-4 font-semibold">{t('commission.credit')}</p>}
      <Panel
        className="mb-6"
        title={t('commission.settlements')}
        action={<button type="button" className="button" onClick={() => setPaying(true)}>{t('commission.declare')}</button>}
      >
        {paying && (
          <PaidForm
            outstanding={data.outstanding - data.awaiting}
            onSaved={() => {
              setPaying(false);
              reload();
            }}
            onClose={() => setPaying(false)}
          />
        )}
        {data.awaiting > 0 && (
          <p className="border-b border-line px-5 py-3 text-sm font-semibold">
            {t('commission.awaiting', { amount: formatMoney(data.awaiting) })}
          </p>
        )}
        {data.settlements.length === 0 && <p className="p-5 text-ink-soft">{t('commission.noSettlements')}</p>}
        <ul className="divide-y divide-line">
          {data.settlements.map((item) => <li key={item.id}><SettlementRow item={item} /></li>)}
        </ul>
      </Panel>
    </>
  );
}

function Entries({ statement }: { statement: Statement }) {
  const { t, formatMoney, formatDateTime } = useI18n();
  const {
    shown, page, pageCount, changePage, listRef,
  } = usePaging(statement.entries, PAGE_SIZE);
  function download() {
    saveFile(toCsv([
      [t('commission.when'), t('commission.what'), t('commission.note'), t('commission.amount'), t('commission.balance')],
      [statement.dateFrom, t('commission.opening'), '', '', statement.openingBalance],
      ...statement.entries.map((entry) => [
        localDate(entry.at), t(`commissionEntry.${entry.kind}`), entry.note, entry.amount, entry.balance,
      ]),
      [statement.dateTo, t('commission.closing'), '', '', statement.closingBalance],
    ]), `transpohub-commission-${statement.dateFrom}-${statement.dateTo}.csv`);
  }
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3">
        <p className="tabular-nums">
          {t('commission.opening')} <strong>{formatMoney(statement.openingBalance)}</strong>
          {' · '}{t('commission.closing')} <strong>{formatMoney(statement.closingBalance)}</strong>
        </p>
        <button type="button" className="button button-quiet" onClick={download}>
          <Download size={18} aria-hidden="true" />
          {t('commission.download')}
        </button>
      </div>
      {shown.length === 0 && <p className="p-5 text-ink-soft">{t('commission.noEntries')}</p>}
      <ul ref={listRef} tabIndex={-1} className="divide-y divide-line">
        {shown.map((entry) => (
          <li key={entry.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
            <div className="min-w-0">
              <p className="font-semibold">{t(`commissionEntry.${entry.kind}`)}</p>
              <p className="text-sm break-words text-ink-soft">
                {[formatDateTime(entry.at), entry.note].filter(Boolean).join(' · ')}
              </p>
            </div>
            <p className="text-right tabular-nums">
              <span className="block font-semibold">{formatMoney(entry.amount)}</span>
              <span className="block text-sm text-ink-soft">{t('commission.balanceAfter', { amount: formatMoney(entry.balance) })}</span>
            </p>
          </li>
        ))}
      </ul>
      {pageCount > 1 && <div className="pb-5"><Pagination page={page} pageCount={pageCount} onChange={changePage} /></div>}
    </>
  );
}

function StatementPanel() {
  const { t } = useI18n();
  const today = localDate();
  const [from, setFrom] = useState(addDays(today, -29));
  const [to, setTo] = useState(today);
  const isValid = Boolean(from && to) && from <= to && addDays(from, 365) >= to;
  return (
    <Panel title={t('commission.statement')}>
      <div className="flex flex-wrap gap-4 border-b border-line p-5">
        <Field label={t('commission.from')} type="date" max={today} value={from} error={isValid ? undefined : 'dateRange'} onChange={(event: Change) => setFrom(event.target.value)} />
        <Field label={t('commission.to')} type="date" max={today} value={to} onChange={(event: Change) => setTo(event.target.value)} />
      </div>
      {isValid && (
        <div className="px-0">
          <Loaded key={`${from}-${to}`} id={`commission-${from}-${to}`} load={() => api.getCommissionStatement(from, to)}>
            {(statement: Statement) => <Entries statement={statement} />}
          </Loaded>
        </div>
      )}
    </Panel>
  );
}

export function OperatorCommission() {
  const { t } = useI18n();
  return (
    <>
      <PageHeading title={t('commission.title')} />
      <Loaded id="own-commission" load={api.getOwnCommission}>
        {(data: OwnCommission, { setData }) => (
          <Balance data={data} reload={async () => setData(await api.getOwnCommission())} />
        )}
      </Loaded>
      <StatementPanel />
    </>
  );
}
