// The merchant accounts passengers pay the company into. An administrator checks each one before it
// is used. An account that has been in use can't change: a new one takes its place.
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { api } from '../../api/index.js';
import { Tag } from '../../components/common/Tag.tsx';
import { Field } from '../../components/ui.jsx';
import { useI18n } from '../../state/language.tsx';
import {
  ACCOUNT_CREDENTIALS, ACCOUNT_PROVIDERS, type AccountProvider, type AccountState,
  type PaymentAccount,
} from '../../types/finance.ts';
import {
  Loaded, PageHeading, Panel, Problem, useChange,
} from '../agency/shared.jsx';
import {
  FormButtons, formStyle, rowStyle, smallButton, type Change,
} from './shared.tsx';

const tones: Record<AccountState, 'good' | 'waiting' | 'quiet' | 'bad'> = {
  checking: 'waiting', refused: 'bad', ready: 'waiting', active: 'good', suspended: 'bad', replaced: 'quiet',
};

export function AccountTag({ state }: { state: AccountState }) {
  const { t } = useI18n();
  return <Tag tone={tones[state]}>{t(`payAccountState.${state}`)}</Tag>;
}

function AccountForm({ account, onSaved, onClose }: {
  account: PaymentAccount | null; onSaved: (saved: PaymentAccount) => void; onClose: () => void;
}) {
  const { t } = useI18n();
  const [provider, setProvider] = useState<AccountProvider>(
    account && account.provider !== 'card' ? account.provider : 'mtn_momo',
  );
  const [merchantId, setMerchantId] = useState(account?.merchantId ?? '');
  const [credentials, setCredentials] = useState<Record<string, string>>({});
  const [problems, setProblems] = useState<Record<string, string>>({});
  const names = ACCOUNT_CREDENTIALS[provider];
  const values = Object.fromEntries(names.map((name) => [name, credentials[name] ?? '']));
  const saving = useChange(
    () => api.savePaymentAccount({ provider, merchantId, credentials: values }, account?.id),
    (saved: PaymentAccount) => {
      toast.success(t('payAccount.sent'));
      onSaved(saved);
    },
  );
  const errors: Record<string, string | undefined> = { ...saving.errors, ...problems };

  function submit() {
    // The backend takes all the details or, for a correction, none.
    const isKept = Boolean(account) && names.every((name) => !values[name]!.trim());
    const found: Record<string, string> = {};
    if (merchantId.trim().length < 2) found.merchantId = 'merchantId';
    if (!isKept) for (const name of names) if (!values[name]!.trim()) found[name] = 'credential';
    setProblems(found);
    if (Object.keys(found).length === 0) saving.run();
  }

  return (
    <form
      noValidate
      className={formStyle}
      autoComplete="off"
      aria-label={t(account ? 'payAccount.edit' : 'payAccount.add')}
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          as="select"
          label={t('payAccount.provider')}
          value={provider}
          disabled={Boolean(account)}
          onChange={(event: Change) => {
            setProvider(event.target.value as AccountProvider);
            setProblems({});
          }}
        >
          {ACCOUNT_PROVIDERS.map((id) => <option key={id} value={id}>{t(`payProvider.${id}`)}</option>)}
        </Field>
        <Field
          label={t('payAccount.merchantId')}
          autoComplete="off"
          maxLength={100}
          value={merchantId}
          error={errors.merchantId}
          onChange={(event: Change) => setMerchantId(event.target.value)}
        />
      </div>
      <p className="text-sm text-ink-soft">
        {t(account ? 'payAccount.keepSecrets' : 'payAccount.secretsHint')}
      </p>
      <div className="grid gap-4 sm:grid-cols-3">
        {names.map((name) => (
          <Field
            key={name}
            type="password"
            label={t(`payCredential.${name}`)}
            autoComplete="new-password"
            maxLength={500}
            value={values[name]}
            error={errors[name]}
            onChange={(event: Change) => setCredentials({ ...credentials, [name]: event.target.value })}
          />
        ))}
      </div>
      <Problem error={saving.error} />
      <FormButtons busy={saving.busy} onClose={onClose}>{t('payAccount.send')}</FormButtons>
    </form>
  );
}

function AccountList({ accounts, setAccounts }: {
  accounts: PaymentAccount[]; setAccounts: (accounts: PaymentAccount[]) => void;
}) {
  const { t, formatDateTime } = useI18n();
  /** The account being edited, or 'new'. */
  const [open, setOpen] = useState('');
  const close = () => setOpen('');
  return (
    <>
      {!accounts.some(({ state }) => state === 'active') && (
        <p className="mb-5 rounded-xl bg-accent-pale p-4 font-semibold">{t('payAccount.noneActive')}</p>
      )}
      <Panel
        title={t('payAccount.title')}
        action={(
          <button type="button" className="button" onClick={() => setOpen('new')}>
            <Plus size={18} aria-hidden="true" />
            {t('payAccount.add')}
          </button>
        )}
      >
        {open === 'new' && (
          <AccountForm
            account={null}
            onSaved={(saved) => {
              setAccounts([saved, ...accounts]);
              close();
            }}
            onClose={close}
          />
        )}
        {accounts.length === 0 && <p className="p-5 text-ink-soft">{t('payAccount.none')}</p>}
        <ul className="divide-y divide-line">
          {accounts.map((account) => (
            <li key={account.id}>
              <div className={rowStyle}>
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 font-semibold">
                    {t(`payProvider.${account.provider}`)}
                    <span className="font-medium break-all text-ink-soft">{account.merchantId}</span>
                    <AccountTag state={account.state} />
                  </p>
                  <p className="text-sm text-ink-soft">
                    {t(`payAccountHint.${account.state}`)}
                    {account.isTest && ` ${t('payAccount.test')}`}
                  </p>
                  {account.reason && (
                    <p className="text-sm">{t('payAccount.reason', { reason: account.reason })}</p>
                  )}
                  <p className="text-sm break-all text-ink-soft">
                    {t('payAccount.callback', { url: account.callbackUrl })}
                  </p>
                  <p className="text-sm text-ink-soft">
                    {t('payAccount.added', { date: formatDateTime(account.createdAt) })}
                  </p>
                </div>
                {account.canEdit && account.provider !== 'card' && (
                  <button
                    type="button"
                    className={`${smallButton} button-quiet flex-none`}
                    aria-label={t('agency.editLabel', { name: account.merchantId })}
                    onClick={() => setOpen(account.id)}
                  >
                    {t('agency.edit')}
                  </button>
                )}
              </div>
              {open === account.id && (
                <AccountForm
                  account={account}
                  onSaved={(saved) => {
                    setAccounts(accounts.map((item) => (item.id === saved.id ? saved : item)));
                    close();
                  }}
                  onClose={close}
                />
              )}
            </li>
          ))}
        </ul>
      </Panel>
    </>
  );
}

export function PaymentAccounts() {
  const { t } = useI18n();
  return (
    <>
      <PageHeading title={t('payAccount.title')} />
      <p className="mb-5 max-w-2xl text-ink-soft">{t('payAccount.intro')}</p>
      <Loaded id="payment-accounts" load={api.listPaymentAccounts}>
        {(accounts: PaymentAccount[], { setData }) => (
          <AccountList accounts={accounts} setAccounts={setData} />
        )}
      </Loaded>
    </>
  );
}
