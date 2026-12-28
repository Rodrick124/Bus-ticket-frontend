import { useLocation } from 'react-router';
import { config } from '../config.ts';
import { useI18n } from '../state/language.tsx';

/** Opens an email to support that already says where and when. Hidden until support has an address. */
export function ReportProblem({ className = 'link' }: { className?: string }) {
  const { t, formatDateTime } = useI18n();
  const { pathname } = useLocation();
  const { email } = config.support;
  if (!email) return null;
  const subject = t('common.reportSubject', { product: config.productName });
  // Only the path: the rest of an address can hold a password or email code.
  const bodyNow = () => t('common.reportBody', {
    page: window.location.origin + pathname, time: formatDateTime(new Date().toISOString()),
  });
  const address = () => `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(bodyNow())}`;
  return (
    <a
      className={className}
      href={address()}
      // The page can have been open for a while, so the time is set again.
      onClick={(event) => { event.currentTarget.href = address(); }}
    >
      {t('common.reportProblem')}
    </a>
  );
}
