import { api } from '../../api/index.js';
import { StatCards } from '../../components/common/StatCards.tsx';
import { useI18n } from '../../state/language.tsx';
import { Loaded, PageHeading, Panel } from '../agency/shared.jsx';

export function AdminOverview() {
  const { t, formatDateTime } = useI18n();
  return (
    <>
      <PageHeading title={t('admin.title')} />
      <Loaded id="admin-overview" load={api.getAdminOverview}>
        {({ stats, log }) => (
          <>
            <StatCards
              stats={Object.entries(stats).map(([key, value]) => ({
                key, label: t(`adminStat.${key}`), value,
              }))}
            />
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
