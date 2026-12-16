import { api } from '../../api/index.js';
import { useI18n } from '../../state/language.tsx';
import { Report } from '../agency/Analytics.jsx';
import { Loaded, PageHeading } from '../agency/shared.jsx';

export function AdminAnalytics() {
  const { t } = useI18n();
  return (
    <>
      <PageHeading title={t('analytics.title')} />
      <Loaded id="admin-analytics" load={api.listAllBookings}>
        {({ bookings }) => <Report bookings={bookings} byAgency />}
      </Loaded>
    </>
  );
}
