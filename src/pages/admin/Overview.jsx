import { KeyRound, ScrollText, Settings, ShieldCheck } from 'lucide-react';
import { Suspense } from 'react';
import { Link } from 'react-router';
import { api } from '../../api/index.js';
import { StatCards } from '../../components/common/StatCards.tsx';
import { lazyPage } from '../../components/lazyPage.ts';
import { Loading } from '../../components/ui.jsx';
import { config } from '../../config.ts';
import { can, PERMISSIONS } from '../../constants/permissions.ts';
import { bookingUpdates } from '../../domain/liveUpdates.ts';
import { useI18n } from '../../state/language.tsx';
import { useSession } from '../../state/session.tsx';
import { Loaded, PageHeading, Panel } from '../agency/shared.jsx';
import { actionLabel, PaymentStateTag, targetLabel } from './common.tsx';

// Only with the backend, and in a file of its own because of the chart library.
const PlatformCharts = lazyPage(() => import('./PlatformCharts.tsx'), 'PlatformCharts');

/** Where the super admin's tools are. */
function SuperAdminTools() {
  const { t } = useI18n();
  const tools = [
    ['/super-admin/admins', 'superAdmin.admins', 'superAdmin.adminsHint', ShieldCheck],
    ['/super-admin/roles', 'superAdmin.roles', 'superAdmin.rolesHint', KeyRound],
    ['/admin/settings', 'platformSettings.title', 'superAdmin.settingsHint', Settings],
    ['/admin/audit', 'audit.title', 'superAdmin.auditHint', ScrollText],
  ];
  return (
    <ul className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {tools.map(([to, title, hint, Icon]) => (
        <li key={to}>
          <Link to={to} className="card flex h-full gap-3 p-4 hover:border-brand">
            <Icon size={22} strokeWidth={1.75} className="mt-0.5 flex-none text-brand" aria-hidden="true" />
            <span>
              <span className="block font-semibold">{t(title)}</span>
              <span className="block text-sm text-ink-soft">{t(hint)}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** @param {{ superAdmin?: boolean }} props */
export function AdminOverview({ superAdmin = false }) {
  const { t, formatDateTime, formatMoney } = useI18n();
  const { user } = useSession();
  return (
    <>
      <PageHeading title={t(superAdmin ? 'superAdmin.title' : 'admin.title')} />
      {superAdmin && <SuperAdminTools />}
      <Loaded id="admin-overview" live={bookingUpdates} load={api.getAdminOverview}>
        {({
          stats, log, waiting, money, payments,
        }) => (
          <>
            {stats.applications > 0 && (
              <p className="mb-5 rounded-2xl bg-accent-pale p-4">
                {t('operatorAdmin.waiting', { count: stats.applications })}{' '}
                <Link className="link font-semibold" to="/admin/operators?status=pending">
                  {t('operatorAdmin.review')}
                </Link>
              </p>
            )}
            {/* Only with the backend. */}
            {[
              [waiting?.applications, 'operatorAdmin.waiting', '/admin/operators?status=pending'],
              [waiting?.accounts, 'payReview.waiting', '/admin/payment-accounts?state=checking'],
              [waiting?.settlements, 'commissionAdmin.waiting', '/admin/fees'],
              [waiting?.refunds, 'refundAdmin.waiting', '/admin/refunds'],
            ].map(([count, key, to]) => count > 0 && (
              <p key={key} className="mb-5 rounded-2xl bg-accent-pale p-4">
                {t(key, { count })}{' '}
                <Link className="link font-semibold" to={to}>{t('operatorAdmin.review')}</Link>
              </p>
            ))}
            <StatCards
              stats={Object.entries(stats).map(([key, value]) => ({
                key, label: t(`adminStat.${key}`), value: key === 'revenue' ? formatMoney(value) : value,
              }))}
            />
            {money && (
              <>
                <h2 className="mb-3 text-lg">{t('adminMoney.title')}</h2>
                <StatCards
                  stats={['net', 'seats', 'refundsDue', 'commission'].map((key) => ({
                    key,
                    label: t(`adminMoney.${key}`),
                    value: key === 'seats' ? money[key] : formatMoney(money[key]),
                  }))}
                />
              </>
            )}
            {config.live && <Suspense fallback={<Loading />}><PlatformCharts /></Suspense>}
            {payments && (
              <Panel
                title={t('adminMoney.latest')}
                className="mb-6"
                action={<Link className="link text-sm font-semibold" to="/admin/payments">{t('adminMoney.all')}</Link>}
              >
                {payments.length === 0 && <p className="p-5 text-ink-soft">{t('paymentAdmin.none')}</p>}
                <ul className="divide-y divide-line">
                  {payments.map((payment) => (
                    <li key={payment.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                      <div className="min-w-0">
                        <p className="flex flex-wrap items-center gap-2 font-semibold">
                          <Link className="link reference" to={`/admin/payments?reference=${payment.reference}`}>
                            {payment.reference}
                          </Link>
                          <PaymentStateTag state={payment.state} t={t} />
                        </p>
                        <p className="text-sm break-words text-ink-soft">
                          {[formatDateTime(payment.at), payment.company, t(`paymentMethod.${payment.method}`)]
                            .filter(Boolean).join(' · ')}
                        </p>
                      </div>
                      <p className="font-semibold tabular-nums">{formatMoney(payment.amount)}</p>
                    </li>
                  ))}
                </ul>
              </Panel>
            )}
            <Panel
              title={t('admin.recent')}
              action={can(user, PERMISSIONS.AUDIT_READ) && (
                <Link className="link text-sm font-semibold" to="/admin/audit">{t('audit.seeAll')}</Link>
              )}
            >
              {log.length === 0 && <p className="p-5 text-ink-soft">{t('admin.noChanges')}</p>}
              <ul className="divide-y divide-line">
                {log.map((entry) => (
                  <li key={entry.id} className="px-5 py-3">
                    <p className="font-medium break-words">
                      {actionLabel(t, entry.action)}
                      {entry.target && ` · ${targetLabel(t, entry.target)}`}
                    </p>
                    <p className="text-sm text-ink-soft">
                      {formatDateTime(entry.at)}
                      {entry.actorName && ` · ${entry.actorName}`}
                    </p>
                  </li>
                ))}
              </ul>
            </Panel>
          </>
        )}
      </Loaded>
    </>
  );
}
