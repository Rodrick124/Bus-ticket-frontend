import { api } from '../../api/index.js';
import { useI18n } from '../../state/language.jsx';
import { Loaded, PageHeading, Panel } from '../agency/shared.jsx';

export function AdminOverview() {
  const { t, formatDateTime } = useI18n();
  return (
    <>
      <PageHeading title={t('admin.title')} />
      <Loaded id="admin-overview" load={api.getAdminOverview}>
        {({ stats, log }) => (
          <>
            <dl className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {Object.entries(stats).map(([key, value]) => (
                <div key={key} className="card p-4">
                  <dt className="text-sm text-ink-soft">{t(`adminStat.${key}`)}</dt>
                  <dd className="text-xl font-semibold tabular-nums">{value}</dd>
                </div>
              ))}
            </dl>
            <Panel title={t('admin.recent')}>
              {log.length === 0 && <p className="p-5 text-ink-soft">{t('admin.noChanges')}</p>}
              <ul className="divide-y divide-line">
                {log.map((entry) => (
                  <li key={entry.id} className="px-5 py-3">
                    <p className="font-medium break-words">
                      {t(`adminAction.${entry.action}`)}{' · '}{entry.target}
                    </p>
                    <p className="text-sm text-ink-soft">
                      {formatDateTime(entry.at)}{' · '}{entry.by}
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
