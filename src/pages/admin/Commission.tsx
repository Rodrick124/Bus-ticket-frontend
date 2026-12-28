// The platform's commission: rates, what each company owes, and the payments to confirm. Replaces
// the demo's service fees when the backend is connected.
import { Banknote, Percent, Undo2, Wallet } from 'lucide-react';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { api } from '../../api/index.js';
import { StatCards } from '../../components/common/StatCards.tsx';
import { ConfirmDialog } from '../../components/modals/ConfirmDialog.tsx';
import { Field } from '../../components/ui.jsx';
import { useAction } from '../../hooks.js';
import { useI18n } from '../../state/language.tsx';
import {
  SETTLEMENT_STATUSES, type AdminCommission as Data, type SettlementStatus,
} from '../../types/finance.ts';
import {
  Loaded, PageHeading, Panel, Problem, useChange,
} from '../agency/shared.jsx';
import { SettlementRow } from '../live/Commission.tsx';
import {
  FormButtons, formStyle, rowStyle, smallButton, type Change,
} from '../live/shared.tsx';
import { ReasonForm } from './ReasonForm.tsx';

type Company = Data['companies'][number];
type Settlement = Data['settlements'][number];

/** Accepts 7.5 and 7,5. Null when it is not a rate from 0 to 100 with at most two decimals. */
function parseRate(text: string) {
  const value = text.trim().replace(',', '.');
  return /^\d{1,3}(\.\d{1,2})?$/.test(value) && Number(value) <= 100 ? Number(value) : null;
}

/** The rate of one company, or without `operatorId` the platform's, with its rule for cash sales. */
function RateForm({ label, rate, includeCash = false, operatorId, onSaved, onClose }: {
  label: string; rate: number | null; includeCash?: boolean; operatorId?: string; onSaved: () => Promise<void>; onClose: () => void;
}) {
  const { t } = useI18n();
  const [value, setValue] = useState(rate === null ? '' : String(rate));
  const [withCash, setWithCash] = useState(includeCash);
  const [problem, setProblem] = useState('');
  const save = (change: () => Promise<void>) => async () => {
    await change();
    toast.success(t('agency.saved'));
    onClose();
    await onSaved();
  };
  const saving = useChange(save(() => (operatorId
    ? api.saveCommissionRate(operatorId, parseRate(value)!)
    : api.savePlatformCommission(parseRate(value)!, withCash))), () => {});
  const removing = useAction(save(() => api.removeCommissionRate(operatorId!)));
  const errors: Record<string, string | undefined> = saving.errors;
  return (
    <form
      noValidate
      className={formStyle}
      aria-label={label}
      onSubmit={(event) => {
        event.preventDefault();
        const isWrong = parseRate(value) === null;
        setProblem(isWrong ? 'rate' : '');
        if (!isWrong) saving.run();
      }}
    >
      <Field
        className="w-full sm:w-64"
        label={label}
        hint={t('commissionAdmin.rateHint')}
        inputMode="decimal"
        autoComplete="off"
        value={value}
        error={problem || errors.rate}
        onChange={(event: Change) => setValue(event.target.value)}
      />
      {!operatorId && (
        <label className="flex items-start gap-3">
          <input
            type="checkbox"
            className="mt-0.5 size-5 flex-none"
            checked={withCash}
            aria-describedby="include-cash-hint"
            onChange={(event) => setWithCash(event.target.checked)}
          />
          <span>
            <span className="block font-medium">{t('commissionAdmin.includeCash')}</span>
            <span id="include-cash-hint" className="block text-sm text-ink-soft">{t('commissionAdmin.includeCashHint')}</span>
          </span>
        </label>
      )}
      <Problem error={saving.error ?? removing.error} />
      <FormButtons busy={saving.busy || removing.busy} onClose={onClose} />
      {operatorId && rate !== null && (
        <button type="button" className={`${smallButton} button-quiet justify-self-start`} disabled={saving.busy || removing.busy} onClick={() => removing.run()}>
          {t('commissionAdmin.usePlatform')}
        </button>
      )}
    </form>
  );
}

function CorrectionForm({ company, onSaved, onClose }: {
  company: Company; onSaved: () => Promise<void>; onClose: () => void;
}) {
  const { t } = useI18n();
  const [sign, setSign] = useState('-1');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [problems, setProblems] = useState<Record<string, string>>({});
  // One key for as long as the form stays the same, so a repeated request counts once.
  const key = useRef(crypto.randomUUID());
  const change = (set: (value: string) => void) => (event: Change) => {
    key.current = crypto.randomUUID();
    set(event.target.value);
  };
  const saving = useChange(async () => {
    await api.adjustCommission({ operatorId: company.id, amount: Number(sign) * Number(amount), reason }, key.current);
    toast.success(t('commissionAdmin.corrected'));
    onClose();
    await onSaved();
  }, () => {});
  const errors: Record<string, string | undefined> = { ...saving.errors, ...problems };
  return (
    <form
      noValidate
      className={formStyle}
      aria-label={t('commissionAdmin.correctLabel', { company: company.name })}
      onSubmit={(event) => {
        event.preventDefault();
        const found: Record<string, string> = {};
        if (!/^[1-9]\d*$/.test(amount.trim())) found.amount = 'wholeAmount';
        if (reason.trim().length < 5) found.reason = 'reason';
        setProblems(found);
        if (Object.keys(found).length === 0) saving.run();
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field as="select" label={t('commissionAdmin.direction')} value={sign} onChange={change(setSign)}>
          <option value="-1">{t('commissionAdmin.owesLess')}</option>
          <option value="1">{t('commissionAdmin.owesMore')}</option>
        </Field>
        <Field label={t('commission.amount')} inputMode="numeric" autoComplete="off" value={amount} error={errors.amount} onChange={change(setAmount)} />
      </div>
      <Field label={t('agency.reason')} hint={t('payReview.reasonHint')} maxLength={500} value={reason} error={errors.reason} onChange={change(setReason)} />
      <Problem error={saving.error} />
      <FormButtons busy={saving.busy} onClose={onClose} />
    </form>
  );
}

function CompanyRow({ company, platformRate, reload }: {
  company: Company; platformRate: number | null; reload: () => Promise<void>;
}) {
  const { t, formatMoney, formatNumber } = useI18n();
  const [open, setOpen] = useState<'' | 'rate' | 'correct'>('');
  const { name, ownRate, outstanding } = company;
  const props = { onSaved: reload, onClose: () => setOpen('') };
  return (
    <>
      <div className={rowStyle}>
        <div className="min-w-0">
          <p className="font-semibold break-words">{name}</p>
          <p className="text-sm text-ink-soft tabular-nums">
            {t('commissionAdmin.owes', { amount: formatMoney(outstanding) })}{' · '}
            {t(ownRate === null ? 'commissionAdmin.platformRateOf' : 'commissionAdmin.ownRateOf', { rate: formatNumber(ownRate ?? platformRate ?? 0) })}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={`${smallButton} button-quiet`} aria-label={t('commissionAdmin.ownRateLabel', { company: name })} onClick={() => setOpen('rate')}>
            {t('commissionAdmin.changeRate')}
          </button>
          <button type="button" className={`${smallButton} button-quiet`} aria-label={t('commissionAdmin.correctLabel', { company: name })} onClick={() => setOpen('correct')}>
            {t('commissionAdmin.correct')}
          </button>
        </div>
      </div>
      {open === 'rate' && <RateForm label={t('commissionAdmin.ownRateLabel', { company: name })} rate={ownRate} operatorId={company.id} {...props} />}
      {open === 'correct' && <CorrectionForm company={company} {...props} />}
    </>
  );
}

function SettlementItem({ item, reload }: { item: Settlement; reload: () => Promise<void> }) {
  const { t, formatMoney } = useI18n();
  const [asking, setAsking] = useState<'' | 'confirm' | 'refuse'>('');
  const values = { amount: formatMoney(item.amount), company: item.company };
  const confirming = useAction(async () => {
    await api.confirmSettlement(item.id);
    toast.success(t('commissionAdmin.confirmed'));
    setAsking('');
    await reload();
  });
  return (
    <>
      <SettlementRow item={item} company={item.company}>
        {item.status === 'submitted' && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={smallButton}
              aria-label={t('commissionAdmin.confirmLabel', values)}
              onClick={() => {
                confirming.clearError();
                setAsking('confirm');
              }}
            >
              {t('commissionAdmin.confirm')}
            </button>
            <button type="button" className={`${smallButton} button-quiet`} aria-label={t('commissionAdmin.refuseLabel', values)} onClick={() => setAsking('refuse')}>
              {t('payReview.refuse')}
            </button>
          </div>
        )}
      </SettlementRow>
      {asking === 'refuse' && (
        <ReasonForm
          label={t('commissionAdmin.refuseLabel', values)}
          submitLabel={t('payReview.refuse')}
          onSubmit={async (reason) => {
            await api.rejectSettlement(item.id, reason);
            toast.success(t('commissionAdmin.refused'));
            await reload();
          }}
          onClose={() => setAsking('')}
        />
      )}
      <ConfirmDialog
        open={asking === 'confirm'}
        onClose={() => setAsking('')}
        title={t('commissionAdmin.confirmLabel', values)}
        confirmLabel={t('commissionAdmin.confirm')}
        cancelLabel={t('agency.close')}
        busy={confirming.busy}
        error={confirming.error && <Problem error={confirming.error} />}
        onConfirm={() => confirming.run()}
      >
        <p>{t('commissionAdmin.confirmText', { reference: item.externalReference })}</p>
      </ConfirmDialog>
    </>
  );
}

function Content({ data, status, setStatus, reload }: {
  data: Data; status: SettlementStatus; setStatus: (status: SettlementStatus) => void; reload: () => Promise<void>;
}) {
  const { t, formatMoney, formatNumber } = useI18n();
  const [editing, setEditing] = useState(false);
  const { totals, platformRate, includeCash } = data;
  return (
    <>
      {platformRate === null && <p className="mb-5 rounded-xl bg-accent-pale p-4 font-semibold">{t('commissionAdmin.noRate')}</p>}
      <StatCards
        stats={[
          { key: 'outstanding', label: t('commission.outstanding'), value: formatMoney(totals.outstanding), icon: Wallet },
          { key: 'charged', label: t('commission.charged'), value: formatMoney(totals.charged), icon: Percent },
          { key: 'back', label: t('commission.adjusted'), value: formatMoney(totals.refundAdjustments + totals.otherAdjustments), icon: Undo2 },
          { key: 'settled', label: t('commission.settled'), value: formatMoney(totals.settled), icon: Banknote },
        ]}
      />
      <Panel
        className="mb-6"
        title={t('commissionAdmin.platformRate')}
        action={<button type="button" className="button button-quiet" onClick={() => setEditing(true)}>{t('commissionAdmin.changeRate')}</button>}
      >
        {editing && <RateForm label={t('commissionAdmin.platformRate')} rate={platformRate} includeCash={includeCash} onSaved={reload} onClose={() => setEditing(false)} />}
        <p className="p-5">{t(includeCash ? 'commissionAdmin.rateTextCash' : 'commissionAdmin.rateText', { rate: formatNumber(platformRate ?? 0) })}</p>
      </Panel>
      <Panel
        className="mb-6"
        title={t('commission.settlements')}
        action={(
          <Field as="select" className="w-full sm:w-56" label={t('agency.filterStatus')} value={status} onChange={(event: Change) => setStatus(event.target.value as SettlementStatus)}>
            {SETTLEMENT_STATUSES.map((id) => <option key={id} value={id}>{t(`settlementStatus.${id}`)}</option>)}
          </Field>
        )}
      >
        {data.settlements.length === 0 && <p className="p-5 text-ink-soft">{t('commission.noSettlements')}</p>}
        <ul className="divide-y divide-line">
          {data.settlements.map((item) => <li key={item.id}><SettlementItem item={item} reload={reload} /></li>)}
        </ul>
      </Panel>
      <Panel title={t('commissionAdmin.companies')}>
        {data.companies.length === 0 && <p className="p-5 text-ink-soft">{t('operatorAdmin.none')}</p>}
        <ul className="divide-y divide-line">
          {data.companies.map((company) => (
            <li key={company.id}><CompanyRow company={company} platformRate={platformRate} reload={reload} /></li>
          ))}
        </ul>
      </Panel>
    </>
  );
}

export function AdminCommission() {
  const { t } = useI18n();
  const [status, setStatus] = useState<SettlementStatus>('submitted');
  const load = () => api.getAdminCommission(status);
  return (
    <>
      <PageHeading title={t('commission.title')} />
      <p className="mb-5 max-w-2xl text-ink-soft">{t('commissionAdmin.intro')}</p>
      <Loaded id={`admin-commission-${status}`} load={load}>
        {(data: Data, { setData }) => (
          <Content data={data} status={status} setStatus={setStatus} reload={async () => setData(await load())} />
        )}
      </Loaded>
    </>
  );
}
