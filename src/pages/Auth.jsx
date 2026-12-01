import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router';
import { api } from '../api/index.js';
import { ErrorAlert, Field, Loading, PreviewTool } from '../components/ui.jsx';
import { safeNext } from '../domain/search.js';
import { emailError, onlyErrors, passwordError } from '../domain/validation.js';
import { useAction, useTitle } from '../hooks.js';
import { useI18n } from '../state/language.jsx';
import { useSession } from '../state/session.jsx';

const fieldTypes = {
  email: { label: 'auth.email', type: 'email', autoComplete: 'email' },
  password: { label: 'auth.password', type: 'password', autoComplete: 'current-password' },
  newPassword: {
    label: 'auth.password',
    hint: 'auth.passwordHint',
    type: 'password',
    autoComplete: 'new-password',
  },
};

const validators = {
  email: emailError,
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
  return { next: safeNext(next), withNext };
}

function AuthPage({ title, children }) {
  useTitle(title);
  return (
    <div className="wrap py-10 lg:py-14">
      <div className="card mx-auto max-w-md p-6 sm:p-8">
        <h1 className="mb-6 text-2xl">{title}</h1>
        {children}
      </div>
    </div>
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

function PasswordNote() {
  const { t } = useI18n();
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
  const { user, setUser } = useSession();
  const { next, withNext } = useNext();

  // This also runs after a successful sign-in, and returns the traveler to their page.
  if (user) return <Navigate to={next} replace />;
  return (
    <AuthPage title={t('common.signIn')}>
      <PasswordNote />
      <AuthForm
        fields={['email', 'password']}
        submitLabel={t('common.signIn')}
        busyLabel={t('auth.signingIn')}
        onSubmit={async (values) => setUser(await api.login(values))}
      />
      <p className="mt-6">
        <Link className="link" to={withNext('/forgot-password')}>{t('auth.resetPassword')}</Link>
      </p>
      <TextWithLink className="mt-3" message="auth.newHere" to={withNext('/register')} />
    </AuthPage>
  );
}

export function Register() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { user } = useSession();
  const { next, withNext } = useNext();

  if (user) return <Navigate to={next} replace />;
  return (
    <AuthPage title={t('auth.createTitle')}>
      <PasswordNote />
      <AuthForm
        fields={['email', 'newPassword']}
        submitLabel={t('common.createAccount')}
        busyLabel={t('auth.creating')}
        onSubmit={async ({ email, newPassword }) => {
          const { previewToken } = await api.register({ email, password: newPassword });
          navigate(withNext('/verify-email', { email }), { state: { previewToken } });
        }}
      />
      <TextWithLink className="mt-6" message="auth.haveAccount" to={withNext('/sign-in')} />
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
    <AuthPage title={t('auth.verifyTitle')}>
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
    <AuthPage title={t('auth.checkEmail')}>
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
      <AuthForm
        fields={['email']}
        initial={{ email }}
        submitLabel={t('auth.sendNewLink')}
        busyLabel={t('auth.sending')}
        onSubmit={async (values) => setSent(await api.resendVerification(values))}
      />
    </AuthPage>
  );
}

export function ForgotPassword() {
  const { t } = useI18n();
  const { withNext } = useNext();
  const [sent, setSent] = useState(null);

  if (sent) {
    return (
      <AuthPage title={t('auth.checkEmail')}>
        <p role="status" className="mb-6">{t('auth.resetSent')}</p>
        {sent.previewToken && (
          <PreviewEmail to={withNext('/reset-password', { token: sent.previewToken })} />
        )}
      </AuthPage>
    );
  }
  return (
    <AuthPage title={t('auth.resetPassword')}>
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

export function ResetPassword() {
  const { t } = useI18n();
  const { setUser } = useSession();
  const { withNext } = useNext();
  const [params] = useSearchParams();
  const [done, setDone] = useState(false);
  const token = params.get('token');

  if (done) {
    return (
      <AuthPage title={t('auth.changedTitle')}>
        <p role="status" className="mb-6">{t('auth.changedText')}</p>
        <Link className="button" to={withNext('/sign-in')}>{t('common.signIn')}</Link>
      </AuthPage>
    );
  }
  if (!token) return <Navigate to={withNext('/forgot-password')} replace />;
  return (
    <AuthPage title={t('auth.newPasswordTitle')}>
      <PasswordNote />
      <AuthForm
        fields={['newPassword']}
        submitLabel={t('auth.changePassword')}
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
