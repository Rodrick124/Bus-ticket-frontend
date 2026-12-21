// The signed-in person's details, photo and password. Every dashboard uses these forms.
import { zodResolver } from '@hookform/resolvers/zod';
import { BadgeCheck, Camera, CircleUserRound } from 'lucide-react';
import { useRef, useState } from 'react';
import {
  useForm, type FieldValues, type Path, type UseFormSetError,
} from 'react-hook-form';
import { Link, useLocation } from 'react-router';
import { toast } from 'sonner';
import type { ApiError, RequestError } from '../api/error.ts';
import { api } from '../api/index.js';
import { UserPhoto } from '../components/common/UserPhoto.tsx';
import { ErrorAlert, Field, PreviewTool } from '../components/ui.jsx';
import { useAction, useTitle } from '../hooks.js';
import { photoTypes, toAvatar } from '../services/avatar.ts';
import { useI18n } from '../state/language.tsx';
import { useSession } from '../state/session.tsx';
import type { User } from '../types/domain.ts';
import {
  codeSchema, needsPassword, passwordSchema, profileSchema,
  type CodeValues, type PasswordValues, type ProfileValues,
} from '../validators/profile.ts';

/** The signed-in user. These pages are inside ProtectedRoute, so there always is one. */
const useUser = () => useSession() as ReturnType<typeof useSession> & { user: User };

/** Puts the server's field errors on the fields. Returns true when every error found its field. */
function showFieldErrors<T extends FieldValues>(
  error: RequestError,
  names: Path<T>[],
  setError: UseFormSetError<T>,
) {
  if (error.code !== 'VALIDATION') return false;
  const fields = Object.entries((error as ApiError).fields);
  const known = fields.filter(([name]) => names.includes(name as Path<T>));
  known.forEach(([name, code], index) =>
    setError(name as Path<T>, { message: code }, { shouldFocus: index === 0 }));
  return known.length > 0 && known.length === fields.length;
}

const cardStyle = 'card grid gap-5 p-5 sm:p-8';

function PhotoSection() {
  const { t } = useI18n();
  const { user, setUser } = useUser();
  const input = useRef<HTMLInputElement>(null);
  const uploading = useAction(async (file: File) => {
    setUser(await api.uploadAvatar(await toAvatar(file)));
    toast.success(t('profile.photoSaved'));
  });
  const removing = useAction(async () => {
    setUser(await api.deleteAvatar());
    toast.success(t('profile.photoRemoved'));
  });
  const error = uploading.error ?? removing.error;
  const busy = uploading.busy || removing.busy;
  return (
    <section className={cardStyle} aria-labelledby="photo-title">
      <h2 id="photo-title" className="text-xl">{t('profile.photo')}</h2>
      <div className="flex flex-wrap items-center gap-5">
        <UserPhoto user={user} fallback={CircleUserRound} className="size-24" />
        <div className="flex flex-wrap gap-3">
          {/* The button opens this file field, so it is hidden from everyone. */}
          <input
            ref={input}
            type="file"
            hidden
            accept={photoTypes.join(',')}
            data-testid="photo-input"
            onChange={(event) => {
              const [file] = event.target.files ?? [];
              // Choosing the same file again must also count as a change.
              event.target.value = '';
              removing.clearError();
              if (file) uploading.run(file);
            }}
          />
          <button
            type="button"
            className="button button-quiet"
            disabled={busy}
            onClick={() => input.current?.click()}
          >
            <Camera size={18} aria-hidden="true" />
            {uploading.busy
              ? t('profile.uploading')
              : t(user.avatar ? 'profile.changePhoto' : 'profile.addPhoto')}
          </button>
          {user.avatar && (
            <button
              type="button"
              className="button button-soft"
              disabled={busy}
              onClick={() => {
                uploading.clearError();
                removing.run();
              }}
            >
              {t('profile.removePhoto')}
            </button>
          )}
        </div>
      </div>
      <p className="text-sm text-ink-soft">{t('profile.photoHint')}</p>
      {error && <ErrorAlert error={error} title={t('profile.photoFailed')} />}
    </section>
  );
}

function DetailsForm() {
  const { t } = useI18n();
  const { user, setUser } = useUser();
  const [failure, setFailure] = useState<RequestError | null>(null);
  const {
    register, handleSubmit, setError, reset, watch, formState: { errors, isSubmitting },
  } = useForm<ProfileValues>({
    resolver: zodResolver(profileSchema(user)),
    defaultValues: {
      name: user.name, email: user.email, phone: user.phone ?? '', currentPassword: '',
    },
  });
  const [email, phone] = watch(['email', 'phone']);
  const asksPassword = needsPassword({ email, phone }, user);

  async function submit(values: ProfileValues) {
    setFailure(null);
    try {
      const saved = await api.updateMe(values);
      const emailChanged = saved.email !== user.email;
      setUser(saved);
      reset({
        name: saved.name, email: saved.email, phone: saved.phone, currentPassword: '',
      });
      toast.success(t(emailChanged ? 'profile.savedEmail' : 'account.saved'));
    } catch (error) {
      const failed = error as RequestError;
      if (failed.code === 'UNAUTHENTICATED') setUser(null);
      const shown = showFieldErrors<ProfileValues>(
        failed, ['name', 'email', 'phone', 'currentPassword'], setError,
      );
      if (!shown) setFailure(failed);
    }
  }

  const field = (name: keyof ProfileValues) => ({
    ...register(name), error: errors[name]?.message,
  });
  return (
    <form noValidate onSubmit={handleSubmit(submit)} className={cardStyle}>
      <div>
        <h2 className="text-xl">{t('account.contactTitle')}</h2>
        <p className="mt-1 text-sm text-ink-soft">{t('account.contactText')}</p>
      </div>
      <Field label={t('account.name')} autoComplete="name" {...field('name')} />
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label={t('account.email')} type="email" autoComplete="email" {...field('email')} />
        <Field label={t('account.phone')} type="tel" autoComplete="tel" {...field('phone')} />
      </div>
      {asksPassword && (
        <Field
          label={t('profile.currentPassword')}
          hint={t('profile.whyPassword')}
          type="password"
          autoComplete="current-password"
          {...field('currentPassword')}
        />
      )}
      {failure && (
        <ErrorAlert
          error={failure}
          title={t('account.saveUnconfirmed')}
          advice={t('account.saveRetry')}
        />
      )}
      <div>
        <button type="submit" className="button" disabled={isSubmitting}>
          {isSubmitting ? t('account.saving') : t('account.save')}
        </button>
      </div>
    </form>
  );
}

function PhoneCheck() {
  const { t } = useI18n();
  const { user, setUser } = useUser();
  const [sent, setSent] = useState<{ previewCode: string | null } | null>(null);
  const [failure, setFailure] = useState<RequestError | null>(null);
  const {
    register, handleSubmit, setError, formState: { errors, isSubmitting },
  } = useForm<CodeValues>({ resolver: zodResolver(codeSchema), defaultValues: { code: '' } });
  const sending = useAction(async () => {
    setFailure(null);
    setSent(await api.sendPhoneCode());
  });

  async function submit({ code }: CodeValues) {
    setFailure(null);
    try {
      setUser(await api.verifyPhone(code.trim()));
      toast.success(t('profile.phoneDone'));
    } catch (error) {
      const failed = error as RequestError;
      if (failed.code === 'UNAUTHENTICATED') setUser(null);
      if (!showFieldErrors<CodeValues>(failed, ['code'], setError)) setFailure(failed);
    }
  }

  if (!user.phone) return <p>{t('profile.noPhone')}</p>;
  if (user.phoneVerified) return <Verified>{user.phone}</Verified>;
  return (
    <div className="grid gap-4">
      <p className="break-words">{user.phone}</p>
      {sending.error && <ErrorAlert error={sending.error} title={t('profile.codeFailed')} />}
      {sent && (
        <form noValidate onSubmit={handleSubmit(submit)} className="grid gap-4">
          <p role="status">{t('profile.codeSent', { phone: user.phone })}</p>
          {sent.previewCode && (
            <PreviewTool>
              <p>{t('profile.previewCode', { code: sent.previewCode })}</p>
            </PreviewTool>
          )}
          <Field
            label={t('profile.code')}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            {...register('code')}
            error={errors.code?.message}
          />
          {failure && <ErrorAlert error={failure} title={t('account.saveUnconfirmed')} />}
          <div>
            <button type="submit" className="button" disabled={isSubmitting}>
              {t('profile.checkCode')}
            </button>
          </div>
        </form>
      )}
      <div>
        <button
          type="button"
          className="button button-quiet"
          disabled={sending.busy}
          onClick={() => sending.run()}
        >
          {t(sent ? 'profile.newCode' : 'profile.sendCode')}
        </button>
      </div>
    </div>
  );
}

function Verified({ children }: { children: string }) {
  const { t } = useI18n();
  return (
    <div>
      <p className="break-words">{children}</p>
      <p className="mt-1 flex items-center gap-1.5 text-sm font-medium text-brand-deep">
        <BadgeCheck size={16} aria-hidden="true" />
        {t('account.verified')}
      </p>
    </div>
  );
}

function Verification() {
  const { t } = useI18n();
  const { user } = useUser();
  const { pathname } = useLocation();
  return (
    <section className={cardStyle} aria-labelledby="verify-title">
      <h2 id="verify-title" className="text-xl">{t('profile.verifyTitle')}</h2>
      <div className="grid gap-6 md:grid-cols-2">
        <div>
          <h3 className="mb-2">{t('account.email')}</h3>
          {user.verified
            ? <Verified>{user.email}</Verified>
            : (
              <>
                <p className="break-words">{user.email}</p>
                <Link
                  className="link"
                  to={`/verify-email?next=${encodeURIComponent(pathname)}`}
                >
                  {t('account.verifyEmail')}
                </Link>
              </>
            )}
        </div>
        <div>
          <h3 className="mb-2">{t('account.phone')}</h3>
          <PhoneCheck key={user.phone} />
        </div>
      </div>
    </section>
  );
}

export function PasswordForm() {
  const { t } = useI18n();
  const { setUser } = useUser();
  const [failure, setFailure] = useState<RequestError | null>(null);
  const {
    register, handleSubmit, setError, reset, formState: { errors, isSubmitting },
  } = useForm<PasswordValues>({
    resolver: zodResolver(passwordSchema),
    defaultValues: { currentPassword: '', newPassword: '', repeatPassword: '' },
  });

  async function submit({ currentPassword, newPassword }: PasswordValues) {
    setFailure(null);
    try {
      setUser(await api.changePassword({ currentPassword, newPassword }));
      reset();
      toast.success(t('profile.passwordSaved'));
    } catch (error) {
      const failed = error as RequestError;
      if (failed.code === 'UNAUTHENTICATED') setUser(null);
      const shown = showFieldErrors<PasswordValues>(
        failed, ['currentPassword', 'newPassword'], setError,
      );
      if (!shown) setFailure(failed);
    }
  }

  const field = (name: keyof PasswordValues) => ({
    ...register(name), type: 'password', error: errors[name]?.message,
  });
  return (
    <form noValidate onSubmit={handleSubmit(submit)} className={cardStyle}>
      <div>
        <h2 className="text-xl">{t('auth.changePassword')}</h2>
        <p className="mt-1 text-sm text-ink-soft">{t('profile.passwordText')}</p>
      </div>
      <Field
        label={t('profile.currentPassword')}
        autoComplete="current-password"
        {...field('currentPassword')}
      />
      <Field
        label={t('profile.newPassword')}
        hint={t('auth.passwordHint')}
        autoComplete="new-password"
        {...field('newPassword')}
      />
      <Field
        label={t('profile.repeatPassword')}
        autoComplete="new-password"
        {...field('repeatPassword')}
      />
      {failure && (
        <ErrorAlert
          error={failure}
          title={t('account.saveUnconfirmed')}
          advice={t('account.saveRetry')}
        />
      )}
      <div className="flex flex-wrap items-center gap-5">
        <button type="submit" className="button" disabled={isSubmitting}>
          {isSubmitting ? t('auth.changing') : t('auth.changePassword')}
        </button>
        <Link className="link" to="/forgot-password">{t('profile.forgot')}</Link>
      </div>
    </form>
  );
}

/** `withPassword` is for dashboards without a settings page. */
export function Profile({ withPassword = false }: { withPassword?: boolean }) {
  const { t } = useI18n();
  useTitle(t('account.profile'));
  return (
    <>
      <h1 className="mb-6 text-2xl">{t('account.profile')}</h1>
      <div className="grid max-w-[52rem] gap-5">
        <PhotoSection />
        <DetailsForm />
        <Verification />
        {withPassword && <PasswordForm />}
      </div>
    </>
  );
}
