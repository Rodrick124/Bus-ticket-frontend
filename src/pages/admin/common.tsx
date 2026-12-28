// Small pieces the admin pages share.
import type { ReactNode } from 'react';
import type { useI18n } from '../../state/language.tsx';
import type { AccountStatus, AdminPaymentState } from '../../types/admin.ts';
import type { CompanyStatus } from '../../types/operator.ts';

type Translate = ReturnType<typeof useI18n>['t'];

const operatorTones: Record<CompanyStatus, string> = {
  pending: 'bg-accent-pale text-ink',
  approved: 'bg-success-pale text-ink',
  rejected: 'bg-alert-pale text-ink',
  suspended: 'bg-steel text-ink',
};

const accountTones: Record<AccountStatus, string> = {
  active: 'bg-success-pale text-ink',
  suspended: 'bg-accent-pale text-ink',
  deactivated: 'bg-steel text-ink',
};

function Tag({ tone, children }: { tone: string; children: string }) {
  return (
    <span className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-semibold ${tone}`}>
      <span className="size-2 rounded-full bg-current" aria-hidden="true" />
      {children}
    </span>
  );
}

const paymentTones: Record<AdminPaymentState, string> = {
  successful: 'bg-success-pale text-ink',
  pending: 'bg-accent-pale text-ink',
  failed: 'bg-alert-pale text-ink',
  cancelled: 'bg-steel text-ink',
  partlyRefunded: 'bg-accent-pale text-ink',
  refunded: 'bg-steel text-ink',
};

export function PaymentStateTag({ state, t }: { state: AdminPaymentState; t: Translate }) {
  return <Tag tone={paymentTones[state]}>{t(`adminPayment.${state}`)}</Tag>;
}

export function OperatorStatusTag({ status, t }: { status: CompanyStatus; t: Translate }) {
  return <Tag tone={operatorTones[status]}>{t(`operatorState.${status}`)}</Tag>;
}

export function AccountStatusTag({ status, t }: { status: AccountStatus; t: Translate }) {
  return <Tag tone={accountTones[status]}>{t(`accountStatus.${status}`)}</Tag>;
}

/**
 * The demo's actions have names in the language files. The backend's, such as
 * `operator.approved`, are shown as they are: the audit log is for admins.
 */
export const actionLabel = (t: Translate, action: string) =>
  (/^[a-zA-Z]+$/.test(action) ? t(`adminAction.${action}`) : action);

/** Name and value pairs, two columns on wide screens. */
export function Facts({ facts }: { facts: [string, ReactNode][] }) {
  return (
    <dl className="grid gap-4 p-5 sm:grid-cols-2">
      {facts.map(([name, value]) => (
        <div key={name} className="min-w-0">
          <dt className="text-sm text-ink-soft">{name}</dt>
          <dd className="font-semibold break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
