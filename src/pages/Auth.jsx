import { Ticket, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router';
import { api } from '../api/index.js';
import { PassHeading } from '../components/TripPass.jsx';
import { ErrorAlert, Field, Loading, PreviewTool } from '../components/ui.jsx';
import { useNextPath } from '../components/guards.tsx';
import { config } from '../config.ts';
import {
  emailError, nameError, onlyErrors, passwordError, phoneError,
} from '../domain/validation.ts';
import { useAction, useTitle } from '../hooks.js';
import { useI18n } from '../state/language.tsx';
import { useSession } from '../state/session.tsx';

const fieldTypes = {
  name: { label: 'account.name', type: 'text', autoComplete: 'name' },
  email: { label: 'auth.email', type: 'email', autoComplete: 'email' },
  phone: { label: 'account.phone', type: 'tel', autoComplete: 'tel' },
  password: { label: 'auth.password', type: 'password', autoComplete: 'current-password' },
  newPassword: {
    label: 'auth.password',
    hint: 'auth.passwordHint',
    type: 'password',
    autoComplete: 'new-password',
  },
};

const validators = {
  name: nameError,
  email: emailError,
  phone: phoneError,
  password: (value) => (value ? '' : 'password'),
  newPassword: passwordError,
};

/** Keep the page the traveler came from when they move between account pages. */
function useNext() {
  const [params] = useSearchParams();
  const next = params.get('next');
  const withNext = (path, extra = {}) => {
    const query = new URLSearchParams({ ...extra, ...(next && { next }) }).toString();
    return query ? `${path}?${query}` : path;
  };
  return { next: useNextPath(), withNext };
}

/**
 * A centered heading above a card, like the reservation page. With `aside`, the card has a second
 * section after a dashed line.
 */
function AuthPage({ title, tone, intro, aside, children }) {
  useTitle(title);
  return (
    <div className="wrap py-10 lg:py-14">
      <PassHeading tone={tone} title={title}>{intro && <p>{intro}</p>}</PassHeading>
      <div
        className={`card mx-auto shadow-[0_0.5rem_1.5rem_rgb(11_79_60/0.07)] ${aside ? 'trip-pass max-w-3xl' : 'max-w-md'}`}
      >
        <div className="min-w-0 p-5 sm:p-8">{children}</div>
        {aside && <div className="trip-pass-stub text-center">{aside}</div>}
      </div>
    </div>
  );
}

/** The way to the other account page. */
function OtherWay({ icon: Icon, title, text, to, label }) {
  return (
    <>
      <span className="grid size-14 place-items-center rounded-2xl bg-white text-brand-deep">
        <Icon size={28} strokeWidth={1.75} aria-hidden="true" />
      </span>
      <div>
        <h2 className="text-lg">{title}</h2>
        <p className="mt-1 text-sm text-ink-soft">{text}</p>
      </div>
      <Link className="button button-quiet w-full" to={to}>{label}</Link>
    </>
  );
}

function AuthForm({ fields, initial = {}, submitLabel, busyLabel, onSubmit }) {
  const { t } = useI18n();
  const [values, setValues] = useState(
    () => Object.fromEntries(fields.map((name) => [name, initial[name] ?? ''])),
  );
  const [errors, setErrors] = useState({});
  const submitting = useAction(() => onSubmit(values));

  function handleSubmit(event) {
    event.preventDefault();
    const found = onlyErrors(
      Object.fromEntries(fields.map((name) => [name, validators[name](values[name])])),
    );
    setErrors(found);
    const [firstError] = Object.keys(found);
    if (firstError) event.currentTarget.elements.namedItem(firstError).focus();
    else submitting.run();
  }

  return (
    <form noValidate onSubmit={handleSubmit} className="grid gap-5">
      {submitting.error && (
        <ErrorAlert error={submitting.error} title={t('auth.requestFailed')} />
      )}
      {fields.map((name) => {
        const { label, hint, ...input } = fieldTypes[name];
        return (
          <Field
            key={name}
            name={name}
            {...input}
            label={t(label)}
            hint={hint && t(hint)}
            value={values[name]}
            error={errors[name]}
            onChange={(event) => {
              setValues({ ...values, [name]: event.target.value });
              setErrors({ ...errors, [name]: undefined });
            }}
          />
        );
      })}
      <button type="submit" className="button" disabled={submitting.busy}>
        {submitting.busy ? busyLabel : submitLabel}
      </button>
    </form>
  );
}

/** The demo never checks passwords. The backend does, so the note is only for the demo. */
function PasswordNote() {
  const { t } = useI18n();
  if (config.live) return null;
  return (
    <div className="mb-6">
      <PreviewTool><p className="mt-1">{t('auth.passwordNote')}</p></PreviewTool>
    </div>
  );
}

/** A translated sentence that contains one link. */
function TextWithLink({ message, to, className }) {
  const { rich } = useI18n();
  return (
    <p className={className}>
      {rich(message, {}, { link: (text) => <Link className="link" to={to}>{text}</Link> })}
    </p>
  );
}

export function SignIn() {
  const { t } = useI18n();
  const { setUser } = useSession();
  const { withNext } = useNext();

  // After signing in, GuestRoute sends the person to `next` or to their dashboard.
  return (
    <AuthPage
      title={t('common.signIn')}
      tone="signIn"
      intro={t('auth.signInIntro')}
      aside={(
        <OtherWay
          icon={UserPlus}
          title={t('auth.newHere')}
          text={t('auth.newHereText')}
          to={withNext('/register')}
          label={t('common.createAccount')}
        />
      )}
    >
      <PasswordNote />
      <AuthForm
        fields={['email', 'password']}
        submitLabel={t('common.signIn')}
        busyLabel={t('auth.signingIn')}
        onSubmit={async (values) => setUser(await api.login(values))}
      />
      <p className="mt-5 text-center">
        <Link className="link" to={withNext('/forgot-password')}>{t('auth.resetPassword')}</Link>
      </p>
    </AuthPage>
  );
}

export function Register() {
  const { t, language } = useI18n();
  const navigate = useNavigate();
  const { setUser } = useSession();
  const { withNext } = useNext();

  return (
    <AuthPage
      title={t('auth.createTitle')}
      tone="register"
      intro={t('auth.createIntro')}
      aside={(
        <OtherWay
          icon={Ticket}
          title={t('auth.haveAccount')}
          text={t('auth.haveAccountText')}
          to={withNext('/sign-in')}
          label={t('common.signIn')}
        />
      )}
    >
      <PasswordNote />
      <AuthForm
        fields={[...(config.live ? ['name'] : []), 'email', ...(config.live ? ['phone'] : []), 'newPassword']}
        submitLabel={t('common.createAccount')}
        busyLabel={t('auth.creating')}
        onSubmit={async ({ name, email, phone, newPassword }) => {
          // The backend signs a new account in at once and emails a link to verify it.
          if (config.live) {
            const created = await api.register({
              name, email, phone, password: newPassword, language,
            });
            navigate(withNext('/verify-email', { email }));
            setUser(created);
            return;
          }
          const { previewToken } = await api.register({ email, password: newPassword });
          navigate(withNext('/verify-email', { email }), { state: { previewToken } });
        }}
      />
    </AuthPage>
  );
}

/** Stands in for the email that the real product will send. */
function PreviewEmail({ to }) {
  const { t } = useI18n();
  return (
    <PreviewTool>
      <p className="mt-1">{t('auth.previewEmail')}</p>
      <Link className="link mt-2 inline-block" to={to}>{t('auth.openLink')}</Link>
    </PreviewTool>
  );
}

function ConfirmEmail({ token, next, onNewLink }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { setUser } = useSession();
  const verifying = useAction(async () => {
    setUser(await api.verifyEmail({ token }));
    navigate(next, { replace: true });
  });

  // Verifying takes a click, so email scanners that open links can't use up the token.
  return (
    <AuthPage title={t('auth.verifyTitle')} tone="email">
      {verifying.error
        ? (
          <>
            <ErrorAlert error={verifying.error} title={t('auth.notVerified')} />
            <div className="mt-5 flex flex-wrap gap-3">
              {!verifying.error.code && (
                <button type="button" className="button" onClick={verifying.run}>
                  {t('common.tryAgain')}
                </button>
              )}
              <button type="button" className="button button-quiet" onClick={onNewLink}>
                {t('auth.newLink')}
              </button>
            </div>
          </>
        )
        : (
          <button
            type="button"
            className="button"
            disabled={verifying.busy}
            onClick={verifying.run}
          >
            {verifying.busy ? t('auth.verifying') : t('auth.verify')}
          </button>
        )}
    </AuthPage>
  );
}

export function VerifyEmail() {
  const { t } = useI18n();
  const { user, loading } = useSession();
  const { state } = useLocation();
  const { next, withNext } = useNext();
  const [params, setParams] = useSearchParams();
  const [sent, setSent] = useState(null);
  const token = params.get('token');
  const email = params.get('email') ?? user?.email ?? '';

  // The registration page passes its preview link here.
  const previewToken = sent ? sent.previewToken : state?.previewToken;

  if (token) {
    const getNewLink = () => setParams((current) => {
      current.delete('token');
      return current;
    });
    return <ConfirmEmail token={token} next={next} onNewLink={getNewLink} />;
  }
  if (loading) return <div className="wrap"><Loading /></div>;
  return (
    <AuthPage title={t('auth.checkEmail')} tone="email">
      <p className="mb-6">{t('auth.verifySent')}</p>
      {sent && (
        <p role="status" className="mb-6 font-semibold text-brand-deep">{t('auth.resent')}</p>
      )}
      {previewToken && (
        <div className="mb-6">
          <PreviewEmail to={withNext('/verify-email', { email, token: previewToken })} />
        </div>
      )}
      <h2 className="mb-4 text-xl">{t('auth.needLink')}</h2>
      {config.live
        ? <ResendLink signedIn={Boolean(user)} onSent={setSent} />
        : (
          <AuthForm
            fields={['email']}
            initial={{ email }}
            submitLabel={t('auth.sendNewLink')}
            busyLabel={t('auth.sending')}
            onSubmit={async (values) => setSent(await api.resendVerification(values))}
          />
        )}
    </AuthPage>
  );
}

/** The backend sends a new link only to the signed-in person's own address. */
function ResendLink({ signedIn, onSent }) {
  const { t } = useI18n();
  const { pathname, search } = useLocation();
  const sending = useAction(async () => onSent(await api.resendVerification()));
  if (!signedIn) {
    return (
      <TextWithLink
        message="auth.signInForLink"
        to={`/sign-in?next=${encodeURIComponent(pathname + search)}`}
      />
    );
  }
  return (
    <div className="grid gap-4">
      {sending.error && <ErrorAlert error={sending.error} title={t('auth.requestFailed')} />}
      <button type="button" className="button" disabled={sending.busy} onClick={sending.run}>
        {sending.busy ? t('auth.sending') : t('auth.sendNewLink')}
      </button>
    </div>
  );
}

export function ForgotPassword() {
  const { t } = useI18n();
  const { withNext } = useNext();
  const [sent, setSent] = useState(null);

  if (sent) {
    return (
      <AuthPage title={t('auth.checkEmail')} tone="email">
        <p role="status" className="mb-6">{t('auth.resetSent')}</p>
        {sent.previewToken && (
          <PreviewEmail to={withNext('/reset-password', { token: sent.previewToken })} />
        )}
      </AuthPage>
    );
  }
  return (
    <AuthPage title={t('auth.resetPassword')} tone="password">
      <p className="mb-6">{t('auth.resetIntro')}</p>
      <AuthForm
        fields={['email']}
        submitLabel={t('auth.sendReset')}
        busyLabel={t('auth.sending')}
        onSubmit={async (values) => setSent(await api.forgotPassword(values))}
      />
    </AuthPage>
  );
}

/**
 * With `invitation`, for staff accounts that an admin or operator created: the link in their
 * welcome email lets them choose their first password.
 */
export function ResetPassword({ invitation = false }) {
  const { t } = useI18n();
  const { setUser } = useSession();
  const { withNext } = useNext();
  const [params] = useSearchParams();
  const [done, setDone] = useState(false);
  const token = params.get('token');

  if (done) {
    return (
      <AuthPage title={t(invitation ? 'auth.passwordSetTitle' : 'auth.changedTitle')} tone="done">
        <p role="status" className="mb-6">{t('auth.changedText')}</p>
        <Link className="button" to={withNext('/sign-in')}>{t('common.signIn')}</Link>
      </AuthPage>
    );
  }
  if (!token) return <Navigate to={withNext('/forgot-password')} replace />;
  return (
    <AuthPage title={t(invitation ? 'auth.invitationTitle' : 'auth.newPasswordTitle')} tone="password">
      {invitation && <p className="mb-6">{t('auth.invitationIntro')}</p>}
      <PasswordNote />
      <AuthForm
        fields={['newPassword']}
        submitLabel={t(invitation ? 'auth.setPassword' : 'auth.changePassword')}
        busyLabel={t('auth.changing')}
        onSubmit={async ({ newPassword }) => {
          await api.resetPassword({ token, password: newPassword });
          setUser(await api.me());
          setDone(true);
        }}
      />
      <TextWithLink
        className="mt-6"
        message="auth.linkBroken"
        to={withNext('/forgot-password')}
      />
    </AuthPage>
  );
}
