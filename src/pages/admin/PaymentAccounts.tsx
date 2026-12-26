// Administrators check the merchant accounts of the companies, and choose which one is used.
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { api } from '../../api/index.js';
import { ConfirmDialog } from '../../components/modals/ConfirmDialog.tsx';
import { Field } from '../../components/ui.jsx';
import { useAction } from '../../hooks.js';
import { useI18n } from '../../state/language.tsx';
import { ACCOUNT_STATES, type AccountState, type PaymentAccount } from '../../types/finance.ts';
import {
  Loaded, PageHeading, Panel, Problem,
} from '../agency/shared.jsx';
import { AccountTag } from '../live/PaymentAccounts.tsx';
import { rowStyle, smallButton, type Change } from '../live/shared.tsx';
import { ReasonForm } from './ReasonForm.tsx';

type Reviewed = PaymentAccount & { company: string };

const canActivate = (state: AccountState) => ['ready', 'suspended', 'replaced'].includes(state);

function Account({ account, onChanged }: { account: Reviewed; onChanged: () => Promise<void> }) {
  const { t } = useI18n();
  const [asking, setAsking] = useState<'' | 'refuse' | 'suspend' | 'activate'>('');
  const close = () => setAsking('');
  const { id, company, state } = account;
  const provider = t(`payProvider.${account.provider}`);
  const values = { company, provider };
  const done = async (message: string) => {
    toast.success(message);
    close();
    await onChanged();
  };
  const verifying = useAction(async () => {
    await api.verifyPaymentAccount(id);
    await done(t('payReview.verified'));
  });
  const activating = useAction(async () => {
    await api.activatePaymentAccount(id);
    await done(t('payReview.activated', values));
  });
  return (
    <>
      <div className={rowStyle}>
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 font-semibold">
            <span className="break-words">{company}</span>
            <AccountTag state={state} />
          </p>
          <p className="text-sm break-all text-ink-soft">
            {provider}{' · '}{account.merchantId}
            {account.isTest && ` · ${t('payAccount.test')}`}
          </p>
          {account.reason && <p className="text-sm">{t('payAccount.reason', { reason: account.reason })}</p>}
        </div>
        <div className="flex flex-wrap gap-2 md:justify-end">
          {(state === 'checking' || state === 'refused') && (
            <button type="button" className={smallButton} disabled={verifying.busy} aria-label={t('payReview.verifyLabel', values)} onClick={() => verifying.run()}>
              {t('payReview.verify')}
            </button>
          )}
          {state === 'checking' && (
            <button type="button" className={`${smallButton} button-quiet`} aria-label={t('payReview.refuseLabel', values)} onClick={() => setAsking('refuse')}>
              {t('payReview.refuse')}
            </button>
          )}
          {canActivate(state) && (
            <button
              type="button"
              className={smallButton}
              aria-label={t('payReview.activateLabel', values)}
              onClick={() => {
                activating.clearError();
                setAsking('activate');
              }}
            >
              {t('payReview.activate')}
            </button>
          )}
          {state === 'active' && (
            <button type="button" className={`${smallButton} button-soft`} aria-label={t('payReview.suspendLabel', values)} onClick={() => setAsking('suspend')}>
              {t('payReview.suspend')}
            </button>
          )}
        </div>
      </div>
      {verifying.error && <div className="px-5 pb-4"><Problem error={verifying.error} /></div>}
      {asking === 'refuse' && (
        <ReasonForm
          label={t('payReview.refuseLabel', values)}
          submitLabel={t('payReview.refuse')}
          onSubmit={async (reason) => {
            await api.rejectPaymentAccount(id, reason);
            await done(t('payReview.refused'));
          }}
          onClose={close}
        />
      )}
      {asking === 'suspend' && (
        <ReasonForm
          label={t('payReview.suspendLabel', values)}
          submitLabel={t('payReview.suspend')}
          onSubmit={async (reason) => {
            await api.suspendPaymentAccount(id, reason);
            await done(t('payReview.suspended'));
          }}
          onClose={close}
        />
      )}
      <ConfirmDialog
        open={asking === 'activate'}
        onClose={close}
        title={t('payReview.activateLabel', values)}
        confirmLabel={t('payReview.activate')}
        cancelLabel={t('agency.close')}
        busy={activating.busy}
        error={activating.error && <Problem error={activating.error} />}
        onConfirm={() => activating.run()}
      >
        <p>{t('payReview.activateText', { ...values, merchantId: account.merchantId })}</p>
      </ConfirmDialog>
    </>
  );
}

export function AdminPaymentAccounts() {
  const { t } = useI18n();
  const [params, setParams] = useSearchParams();
  const state = params.get('state') ?? '';
  return (
    <>
      <PageHeading title={t('payAccount.title')} />
      <p className="mb-5 max-w-2xl text-ink-soft">{t('payReview.intro')}</p>
      <Field
        as="select"
        className="mb-5 w-full sm:w-64"
        label={t('agency.filterStatus')}
        value={state}
        onChange={(event: Change) => setParams(event.target.value ? { state: event.target.value } : {}, { replace: true })}
      >
        <option value="">{t('agency.allStatuses')}</option>
        {ACCOUNT_STATES.map((id) => <option key={id} value={id}>{t(`payAccountState.${id}`)}</option>)}
      </Field>
      <Loaded id="accounts-to-review" load={api.listAccountsToReview}>
        {(accounts: Reviewed[], { setData }) => {
          const shown = accounts.filter((account) => !state || account.state === state);
          return (
            <Panel title={t('payReview.count', { count: shown.length })}>
              {shown.length === 0 && <p className="p-5 text-ink-soft">{t('payReview.none')}</p>}
              <ul className="divide-y divide-line">
                {shown.map((account) => (
                  <li key={account.id}>
                    <Account
                      account={account}
                      // Activating one account can also change another.
                      onChanged={async () => setData(await api.listAccountsToReview())}
                    />
                  </li>
                ))}
              </ul>
            </Panel>
          );
        }}
      </Loaded>
    </>
  );
}
