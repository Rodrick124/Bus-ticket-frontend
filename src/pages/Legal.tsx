import { config } from '../config.ts';
import en from '../i18n/legal.en.js';
import fr from '../i18n/legal.fr.js';
import { useI18n } from '../state/language.tsx';
import { MessagePage } from './Info.jsx';

const texts: Record<string, typeof en> = { en, fr };

/** The privacy notice or the terms. A published site shows them only once they are approved. */
export function Legal({ page }: { page: 'privacy' | 'terms' }) {
  const { t, language } = useI18n();
  const { legalApproved, showLegalDraft, preview, support } = config;
  const contact = [support.email, support.phone].filter(Boolean).join(', ');
  return (
    <MessagePage title={t(page === 'privacy' ? 'common.privacy' : 'common.terms')}>
      {!legalApproved && (
        <p className="mt-4 rounded-xl bg-accent-pale p-4 font-semibold">
          {t(showLegalDraft ? 'legal.draft' : 'legal.pending')}
        </p>
      )}
      {preview && <p className="mt-4 text-ink-soft">{t('legal.preview')}</p>}
      {(legalApproved || showLegalDraft) && (texts[language] ?? en)[page].map(({ title, text }) => (
        <section key={title} className="mt-8">
          <h2 className="text-xl">{title}</h2>
          {text.map((paragraph) => <p key={paragraph} className="mt-3">{paragraph}</p>)}
        </section>
      ))}
      {contact && (legalApproved || showLegalDraft) && <p className="mt-3 font-semibold break-words">{contact}</p>}
    </MessagePage>
  );
}
