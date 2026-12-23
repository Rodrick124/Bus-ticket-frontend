// Platform rules, message templates and (super admins only) security settings.
// INTEGRATION PLACEHOLDER: the backend has no settings module yet. The demo keeps what is saved
// here, but bookings still follow src/config.ts, and the page is not offered with the backend.
import { useState, type FormEvent, type ReactNode } from 'react';
import { toast } from 'sonner';
import type { ApiError } from '../../api/error.ts';
import { api } from '../../api/index.js';
import { Alert, ErrorAlert, Field } from '../../components/ui.jsx';
import { config } from '../../config.ts';
import { can, PERMISSIONS } from '../../constants/permissions.ts';
import { useAction } from '../../hooks.js';
import { useI18n } from '../../state/language.tsx';
import { useSession } from '../../state/session.tsx';
import {
  SETTING_LIMITS, TEMPLATE_KEYS, type PlatformSettings, type SettingsSection,
} from '../../types/admin.ts';
import { Loaded, PageHeading, Panel } from '../agency/shared.jsx';

type Values = Record<string, unknown>;

/** One section's form. Each section is saved on its own. */
function SectionForm({
  section, settings, onSaved, children,
}: {
  section: SettingsSection;
  settings: PlatformSettings;
  onSaved: (settings: PlatformSettings) => void;
  children: (bind: {
    value: (name: string) => unknown;
    set: (name: string, value: unknown) => void;
    error: (name: string) => string | undefined;
  }) => ReactNode;
}) {
  const { t } = useI18n();
  const [values, setValues] = useState<Values>(structuredClone(settings[section]) as Values);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const saving = useAction(async () => {
    setErrors({});
    try {
      onSaved(await api.savePlatformSettings!(section, values) as PlatformSettings);
      toast.success(t('platformSettings.saved'));
    } catch (error) {
      const failed = error as ApiError;
      if (failed.code !== 'VALIDATION') throw error;
      setErrors(failed.fields ?? {});
    }
  });
  const path = (name: string) => name.split('.');
  const bind = {
    value: (name: string) => path(name).reduce<unknown>((value, key) => (value as Values)?.[key], values),
    set: (name: string, value: unknown) => {
      const [first = '', second] = path(name);
      setValues(second
        ? { ...values, [first]: { ...(values[first] as Values), [second]: value } }
        : { ...values, [first]: value });
    },
    error: (name: string) => errors[name] || undefined,
  };
  return (
    <form
      noValidate
      aria-label={t(`platformSettings.${section}`)}
      className="grid gap-4 p-5"
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        saving.run();
      }}
    >
      {children(bind)}
      {saving.error && <ErrorAlert error={saving.error} title={t('agency.changeFailed')} />}
      <div>
        <button type="submit" className="button" disabled={saving.busy}>{t('platformSettings.save')}</button>
      </div>
    </form>
  );
}

function NumberField({
  name, bind, suffix,
}: {
  name: string;
  bind: Parameters<Parameters<typeof SectionForm>[0]['children']>[0];
  suffix: string;
}) {
  const { t } = useI18n();
  const [low, high] = SETTING_LIMITS[name] ?? [0, 0];
  return (
    <Field
      type="number"
      inputMode="numeric"
      min={low}
      max={high}
      label={t(`settingName.${name}`)}
      hint={t('platformSettings.limits', { low, high, unit: t(`settingUnit.${suffix}`) })}
      value={String(bind.value(name) ?? '')}
      error={bind.error(name)}
      onChange={(event: { target: { value: string } }) =>
        bind.set(name, event.target.value === '' ? '' : Number(event.target.value))}
    />
  );
}

const RULE_UNITS: Record<string, string> = {
  serviceFeePercent: 'percent',
  paymentDeadlineHours: 'hours',
  cancellationCutoffHours: 'hours',
  refundPercent: 'percent',
  holdMinutes: 'minutes',
};
const SECURITY_UNITS: Record<string, string> = {
  maxFailedSignIns: 'tries',
  lockMinutes: 'minutes',
  sessionDays: 'days',
};

function SettingsPage({ settings, setSettings }: {
  settings: PlatformSettings;
  setSettings: (settings: PlatformSettings) => void;
}) {
  const { t, formatDateTime } = useI18n();
  const { user } = useSession();
  const superAdmin = can(user, PERMISSIONS.ADMINS_MANAGE);
  return (
    <div className="grid gap-6">
      {settings.updatedAt && (
        <p className="text-sm text-ink-soft">
          {t('platformSettings.lastSaved', { date: formatDateTime(settings.updatedAt), name: settings.updatedBy ?? '' })}
        </p>
      )}
      <Panel title={t('platformSettings.rules')}>
        <SectionForm section="rules" settings={settings} onSaved={setSettings}>
          {(bind) => (
            <div className="grid gap-4 sm:grid-cols-2">
              {Object.keys(RULE_UNITS).map((name) => (
                <NumberField key={name} name={name} bind={bind} suffix={RULE_UNITS[name] ?? ''} />
              ))}
            </div>
          )}
        </SectionForm>
      </Panel>
      <Panel title={t('platformSettings.templates')}>
        <SectionForm section="templates" settings={settings} onSaved={setSettings}>
          {(bind) => (
            <>
              <p className="text-sm text-ink-soft">
                {t('platformSettings.templateHint', { names: '{name}, {reference}, {trip}, {deadline}' })}
              </p>
              {TEMPLATE_KEYS.map((key) => (
                <fieldset key={key} className="grid gap-4 rounded-2xl border border-line p-4 sm:grid-cols-2">
                  <legend className="px-1 font-semibold">{t(`templateName.${key}`)}</legend>
                  {(['en', 'fr'] as const).map((language) => {
                    const name = `${key}.${language}`;
                    return (
                      <Field
                        key={language}
                        as="textarea"
                        rows={3}
                        label={t(`platformSettings.${language}`)}
                        value={String(bind.value(name) ?? '')}
                        error={bind.error(name)}
                        onChange={(event: { target: { value: string } }) => bind.set(name, event.target.value)}
                      />
                    );
                  })}
                </fieldset>
              ))}
            </>
          )}
        </SectionForm>
      </Panel>
      {superAdmin && (
        <Panel title={t('platformSettings.security')}>
          <SectionForm section="security" settings={settings} onSaved={setSettings}>
            {(bind) => (
              <>
                <div className="grid gap-4 sm:grid-cols-3">
                  {Object.keys(SECURITY_UNITS).map((name) => (
                    <NumberField key={name} name={name} bind={bind} suffix={SECURITY_UNITS[name] ?? ''} />
                  ))}
                </div>
                <label className="flex items-start gap-3">
                  <input
                    type="checkbox"
                    className="mt-1 size-5 accent-brand"
                    checked={Boolean(bind.value('adminPhoneCheck'))}
                    onChange={(event) => bind.set('adminPhoneCheck', event.target.checked)}
                  />
                  <span>{t('settingName.adminPhoneCheck')}</span>
                </label>
              </>
            )}
          </SectionForm>
        </Panel>
      )}
    </div>
  );
}

export function AdminSettings() {
  const { t } = useI18n();
  return (
    <>
      <PageHeading title={t('platformSettings.title')} />
      <div className="mb-6 max-w-3xl">
        <Alert title={t(config.live ? 'platformSettings.notYet' : 'platformSettings.demo')}>
          {t(config.live ? 'platformSettings.notYetText' : 'platformSettings.demoText')}
        </Alert>
      </div>
      {!config.live && (
        <Loaded id="admin-settings" load={api.getPlatformSettings!} title={t('platformSettings.loadFailed')}>
          {(settings: PlatformSettings, { setData }) => <SettingsPage settings={settings} setSettings={setData} />}
        </Loaded>
      )}
    </>
  );
}
