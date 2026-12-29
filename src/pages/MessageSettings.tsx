// How the backend writes to the signed-in person: the language, and for companies and
// administrators which news also comes by email. The demo sends no messages.
import { useState } from 'react';
import { toast } from 'sonner';
import { api } from '../api/index.js';
import { ErrorAlert, Field } from '../components/ui.jsx';
import { useAction } from '../hooks.js';
import { languages } from '../i18n/translate.js';
import { useI18n } from '../state/language.tsx';
import { useSession } from '../state/session.tsx';
import type { EmailChoice } from '../types/domain.ts';
import { Loaded } from './agency/shared.jsx';

/** Saved as soon as it is chosen, like the language of the site. */
export function MessageLanguage() {
  const { t } = useI18n();
  const { user, setUser } = useSession();
  const saving = useAction(async (language: string) => {
    setUser(await api.saveMessageLanguage(language as 'fr' | 'en'));
    toast.success(t('account.saved'));
  });
  return (
    <div className="grid gap-4">
      <Field
        as="select"
        className="max-w-xs"
        label={t('settings.messageLanguage')}
        hint={t('settings.messageLanguageHint')}
        value={user?.language ?? 'fr'}
        disabled={saving.busy}
        onChange={(event: { target: { value: string } }) => saving.run(event.target.value)}
      >
        {Object.entries(languages).map(([id, { name }]) => (
          <option key={id} value={id} lang={id}>{name}</option>
        ))}
      </Field>
      {saving.error && (
        <ErrorAlert
          error={saving.error}
          title={t('account.saveUnconfirmed')}
          advice={t('account.saveRetry')}
        />
      )}
    </div>
  );
}

function EmailForm({ initial }: { initial: EmailChoice[] }) {
  const { t } = useI18n();
  const [choices, setChoices] = useState(initial);
  const saving = useAction(async () => {
    setChoices(await api.saveEmailChoices(choices));
    toast.success(t('account.saved'));
  });
  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        saving.run();
      }}
    >
      <fieldset>
        <legend className="mb-1 font-semibold">{t('settings.emailMeAbout')}</legend>
        {choices.map(({ type, email }) => (
          <label key={type} className="flex min-h-11 items-center gap-2.5">
            <input
              type="checkbox"
              className="size-5 flex-none"
              checked={email}
              onChange={(event) => setChoices(choices.map((choice) => (
                choice.type === type ? { type, email: event.target.checked } : choice)))}
            />
            {t(`notificationTitle.${type}`)}
          </label>
        ))}
      </fieldset>
      {saving.error && (
        <ErrorAlert
          error={saving.error}
          title={t('account.saveUnconfirmed')}
          advice={t('account.saveRetry')}
        />
      )}
      <div>
        <button type="submit" className="button" disabled={saving.busy}>
          {saving.busy ? t('account.saving') : t('account.save')}
        </button>
      </div>
    </form>
  );
}

/** For companies and administrators. Ticket agents are not sent any news. */
export function EmailChoices() {
  return (
    <Loaded id="email-choices" load={() => api.getEmailChoices()}>
      {(choices: EmailChoice[]) => <EmailForm initial={choices} />}
    </Loaded>
  );
}

/** Both, as cards on the account page of staff and administrators. */
export function MessageSettings() {
  const { t } = useI18n();
  const { user } = useSession();
  return (
    <>
      <section className="card p-5 sm:p-8" aria-labelledby="messages-title">
        <h2 id="messages-title" className="mb-4 text-xl">{t('settings.messages')}</h2>
        <MessageLanguage />
      </section>
      {user?.role !== 'agent' && (
        <section className="card p-5 sm:p-8" aria-labelledby="emails-title">
          <h2 id="emails-title" className="text-xl">{t('settings.notifications')}</h2>
          <p className="mt-1 mb-5 text-sm text-ink-soft">{t('settings.staffNotificationsText')}</p>
          <EmailChoices />
        </section>
      )}
    </>
  );
}
