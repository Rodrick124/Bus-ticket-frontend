import { useState } from 'react';
import { toast } from 'sonner';
import { api } from '../../api/index.js';
import { ConfirmDialog } from '../../components/modals/ConfirmDialog.tsx';
import {
  Alert, ErrorAlert, Field, PreviewTool,
} from '../../components/ui.jsx';
import { config } from '../../config.ts';
import { useAction } from '../../hooks.js';
import { languages } from '../../i18n/translate.js';
import { useI18n } from '../../state/language.tsx';
import { useSession } from '../../state/session.tsx';
import type { NotificationPreferences, NotificationTopic } from '../../types/domain.ts';
import { Loaded, PageHeading } from '../agency/shared.jsx';
import { useChange } from '../agency/shared.jsx';
import { EmailChoices, MessageLanguage } from '../MessageSettings.tsx';
import { PasswordForm } from '../Profile.tsx';

const topics: NotificationTopic[] = ['bookings', 'reminders', 'changes'];
const channels = ['email', 'sms'] as const;

function PreferencesForm({ initial }: { initial: NotificationPreferences }) {
  const { t } = useI18n();
  const [preferences, setPreferences] = useState(initial);
  const saving = useAction(async () => {
    setPreferences(await api.saveNotificationPreferences!(preferences));
    toast.success(t('account.saved'));
  });
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        saving.run();
      }}
    >
      {topics.map((topic) => (
        <fieldset key={topic} className="border-t border-line py-4">
          <legend className="float-left w-full font-semibold">
            {t(`notificationTopic.${topic}`)}
          </legend>
          <p className="clear-left text-sm text-ink-soft">{t(`notificationAbout.${topic}`)}</p>
          <div className="mt-2 flex flex-wrap gap-x-6">
            {channels.map((channel) => (
              <label key={channel} className="flex min-h-11 items-center gap-2.5">
                <input
                  type="checkbox"
                  className="size-5"
                  checked={preferences[topic][channel]}
                  onChange={(event) => setPreferences({
                    ...preferences,
                    [topic]: { ...preferences[topic], [channel]: event.target.checked },
                  })}
                />
                {t(`notificationChannel.${channel}`)}
              </label>
            ))}
          </div>
        </fieldset>
      ))}
      {saving.error && (
        <div className="mb-4">
          <ErrorAlert
            error={saving.error}
            title={t('account.saveUnconfirmed')}
            advice={t('account.saveRetry')}
          />
        </div>
      )}
      <button type="submit" className="button" disabled={saving.busy}>
        {saving.busy ? t('account.saving') : t('account.save')}
      </button>
    </form>
  );
}

function SignOutEverywhere() {
  const { t } = useI18n();
  const { signOut } = useSession();
  const [open, setOpen] = useState(false);
  const signingOut = useAction(() => signOut({ everywhere: true }));
  return (
    <section className="card p-5 sm:p-8" aria-labelledby="devices-title">
      <h2 id="devices-title" className="text-xl">{t('settings.devices')}</h2>
      <p className="mt-1 mb-5 text-sm text-ink-soft">{t('settings.devicesText')}</p>
      <button type="button" className="button button-quiet" onClick={() => setOpen(true)}>
        {t('settings.signOutAll')}
      </button>
      <ConfirmDialog
        open={open}
        onClose={() => setOpen(false)}
        title={t('settings.signOutAllTitle')}
        confirmLabel={t('settings.signOutAll')}
        cancelLabel={t('settings.stay')}
        busy={signingOut.busy}
        onConfirm={() => signingOut.run()}
        error={signingOut.error && <Alert title={t('common.signOutFailed')} />}
      >
        <p>{t('settings.signOutAllText')}</p>
      </ConfirmDialog>
    </section>
  );
}

function DeleteAccount() {
  const { t } = useI18n();
  const { deleteAccount } = useSession();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [problem, setProblem] = useState('');
  const deleting = useChange(() => deleteAccount(password), () => {});
  const errors: Record<string, string | undefined> = deleting.errors;
  return (
    <section className="card p-5 sm:p-8" aria-labelledby="delete-title">
      <h2 id="delete-title" className="text-xl">{t('deleteAccount.title')}</h2>
      <p className="mt-1 mb-5 text-sm text-ink-soft">{t('deleteAccount.text')}</p>
      <button
        type="button"
        className="button button-quiet"
        onClick={() => {
          setPassword('');
          setProblem('');
          deleting.clearError();
          setOpen(true);
        }}
      >
        {t('deleteAccount.open')}
      </button>
      <ConfirmDialog
        open={open}
        onClose={() => setOpen(false)}
        title={t('deleteAccount.confirmTitle')}
        confirmLabel={t('deleteAccount.confirm')}
        busyLabel={t('deleteAccount.deleting')}
        cancelLabel={t('deleteAccount.keep')}
        busy={deleting.busy}
        onConfirm={() => {
          setProblem(password ? '' : 'password');
          if (password) deleting.run();
        }}
        error={deleting.error && <ErrorAlert error={deleting.error} title={t('deleteAccount.failed')} />}
      >
        <ul className="mb-4 list-disc space-y-1 pl-5">
          <li>{t('deleteAccount.erased')}</li>
          <li>{t('deleteAccount.kept')}</li>
          <li>{t('deleteAccount.tickets')}</li>
        </ul>
        <Field
          type="password"
          label={t('deleteAccount.password')}
          autoComplete="current-password"
          value={password}
          error={problem || errors.currentPassword}
          onChange={(event: { target: { value: string } }) => setPassword(event.target.value)}
        />
      </ConfirmDialog>
    </section>
  );
}

export function Settings() {
  const { t, language, changeLanguage } = useI18n();
  const { user } = useSession();
  // With the backend, staff get other news than passengers, and agents none.
  const isStaff = config.live && user?.role !== 'passenger';
  return (
    <>
      <PageHeading title={t('passenger.settings')} />
      <div className="grid max-w-[52rem] items-start gap-5 xl:max-w-none xl:grid-cols-2">
        <div className="grid min-w-0 gap-5">
          {!(isStaff && user?.role === 'agent') && (
            <section className="card p-5 sm:p-8" aria-labelledby="preferences-title">
              <h2 id="preferences-title" className="text-xl">{t('settings.notifications')}</h2>
              <p className="mt-1 mb-5 text-sm text-ink-soft">
                {t(isStaff ? 'settings.staffNotificationsText' : 'settings.notificationsText')}
              </p>
              {isStaff ? <EmailChoices /> : (
                <Loaded id="preferences" load={api.getNotificationPreferences!}>
                  {(data) => <PreferencesForm initial={data as NotificationPreferences} />}
                </Loaded>
              )}
              {!config.live && (
                <div className="mt-5">
                  <PreviewTool><p>{t('settings.previewMessages')}</p></PreviewTool>
                </div>
              )}
            </section>
          )}
          <section className="card p-5 sm:p-8" aria-labelledby="language-title">
            <h2 id="language-title" className="mb-4 text-xl">{t('settings.language')}</h2>
            <Field
              as="select"
              className="max-w-xs"
              label={t('settings.languageLabel')}
              value={language}
              onChange={(event: { target: { value: string } }) => changeLanguage(event.target.value)}
            >
              {Object.entries(languages).map(([id, { name }]) => (
                <option key={id} value={id} lang={id}>{name}</option>
              ))}
            </Field>
            {config.live && <div className="mt-5"><MessageLanguage /></div>}
          </section>
        </div>
        <div className="grid min-w-0 gap-5">
          <PasswordForm />
          <SignOutEverywhere />
          {/* Companies manage their staff, and super admins the admins. */}
          {user?.role === 'passenger' && <DeleteAccount />}
        </div>
      </div>
    </>
  );
}
