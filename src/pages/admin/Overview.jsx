import { KeyRound, ScrollText, Settings, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router';
import { api } from '../../api/index.js';
import { StatCards } from '../../components/common/StatCards.tsx';
import { can, PERMISSIONS } from '../../constants/permissions.ts';
import { bookingUpdates } from '../../domain/liveUpdates.ts';
import { useI18n } from '../../state/language.tsx';
import { useSession } from '../../state/session.tsx';
import { Loaded, PageHeading, Panel } from '../agency/shared.jsx';
import { actionLabel } from './common.tsx';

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
  const { t, formatDateTime } = useI18n();
  const { user } = useSession();
  return (
    <>
      <PageHeading title={t(superAdmin ? 'superAdmin.title' : 'admin.title')} />
      {superAdmin && <SuperAdminTools />}
      <Loaded id="admin-overview" live={bookingUpdates} load={api.getAdminOverview}>
        {({ stats, log, waiting }) => (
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
              [waiting?.accounts, 'payReview.waiting', '/admin/payment-accounts?state=checking'],
              [waiting?.settlements, 'commissionAdmin.waiting', '/admin/fees'],
            ].map(([count, key, to]) => count > 0 && (
              <p key={key} className="mb-5 rounded-2xl bg-accent-pale p-4">
                {t(key, { count })}{' '}
                <Link className="link font-semibold" to={to}>{t('operatorAdmin.review')}</Link>
              </p>
            ))}
            <StatCards
              stats={Object.entries(stats).map(([key, value]) => ({
                key, label: t(`adminStat.${key}`), value,
              }))}
            />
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
                      {entry.target && ` · ${entry.target}`}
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
