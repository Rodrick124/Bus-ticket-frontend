import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router';
import { api } from '../api/index.js';
import { Alert, Field, Loading, PreviewTool } from '../components/ui.jsx';
import { config } from '../config.js';
import { safeNext } from '../domain/search.js';
import { emailError, onlyErrors, passwordError } from '../domain/validation.js';
import { useAction, useTitle } from '../hooks.js';
import { useSession } from '../state/session.jsx';

const passwordHint = `Use ${config.minPasswordLength} to ${config.maxPasswordLength} characters.`;

const fieldTypes = {
  email: { label: 'Email', type: 'email', autoComplete: 'email' },
  password: { label: 'Password', type: 'password', autoComplete: 'current-password' },
  newPassword: {
    label: 'Password', type: 'password', autoComplete: 'new-password', hint: passwordHint,
  },
};

const validators = {
  email: emailError,
  password: (value) => (value ? '' : 'Enter your password.'),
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
  const [values, setValues] = useState(
    () => Object.fromEntries(fields.map((name) => [name, initial[name] ?? ''])),
  );
  const [errors, setErrors] = useState({});
  const submitting = useAction(() => onSubmit(values));
  const { error } = submitting;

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
      {error && (
        <Alert title={error.code ? error.message : 'Your request did not go through'}>
          {!error.code && <p>Check your connection, then try again.</p>}
        </Alert>
      )}
      {fields.map((name) => (
        <Field
          key={name}
          name={name}
          {...fieldTypes[name]}
          value={values[name]}
          error={errors[name]}
          onChange={(event) => {
            setValues({ ...values, [name]: event.target.value });
            setErrors({ ...errors, [name]: undefined });
          }}
        />
      ))}
      <button type="submit" className="button" disabled={submitting.busy}>
        {submitting.busy ? busyLabel : submitLabel}
      </button>
    </form>
  );
}

const PasswordNote = () => (
  <div className="mb-6">
    <PreviewTool>
      <p className="mt-1">
        Passwords aren’t saved or checked. Any password of at least {config.minPasswordLength}{' '}
        characters works, so don’t use a real one.
      </p>
    </PreviewTool>
  </div>
);

export function SignIn() {
  const { user, setUser } = useSession();
  const { next, withNext } = useNext();

  // This also runs after a successful sign-in, and returns the traveler to their page.
  if (user) return <Navigate to={next} replace />;
  return (
    <AuthPage title="Sign in">
      <PasswordNote />
      <AuthForm
        fields={['email', 'password']}
        submitLabel="Sign in"
        busyLabel="Signing in…"
        onSubmit={async (values) => setUser(await api.login(values))}
      />
      <p className="mt-6">
        <Link className="link" to={withNext('/forgot-password')}>Reset your password</Link>
      </p>
      <p className="mt-3">
        New here? <Link className="link" to={withNext('/register')}>Create an account</Link>
      </p>
    </AuthPage>
  );
}

export function Register() {
  const navigate = useNavigate();
  const { user } = useSession();
  const { next, withNext } = useNext();

  if (user) return <Navigate to={next} replace />;
  return (
    <AuthPage title="Create an account">
      <PasswordNote />
      <AuthForm
        fields={['email', 'newPassword']}
        submitLabel="Create account"
        busyLabel="Creating account…"
        onSubmit={async ({ email, newPassword }) => {
          const { previewToken } = await api.register({ email, password: newPassword });
          navigate(withNext('/verify-email', { email }), { state: { previewToken } });
        }}
      />
      <p className="mt-6">
        Already have an account? <Link className="link" to={withNext('/sign-in')}>Sign in</Link>
      </p>
    </AuthPage>
  );
}

/** Stands in for the email that the real product will send. */
function PreviewEmail({ to }) {
  return (
    <PreviewTool>
      <p className="mt-1">No email is sent. Use this link instead.</p>
      <Link className="link mt-2 inline-block" to={to}>Open the link from the email</Link>
    </PreviewTool>
  );
}

function ConfirmEmail({ token, next, onNewLink }) {
  const navigate = useNavigate();
  const { setUser } = useSession();
  const verifying = useAction(async () => {
    setUser(await api.verifyEmail({ token }));
    navigate(next, { replace: true });
  });

  // Verifying takes a click, so email scanners that open links can't use up the token.
  return (
    <AuthPage title="Verify your email">
      {verifying.error
        ? (
          <>
            <Alert title={verifying.error.code
              ? verifying.error.message
              : 'Your email is not verified yet'}
            >
              {!verifying.error.code && <p>Check your connection, then try again.</p>}
            </Alert>
            <div className="mt-5 flex flex-wrap gap-3">
              {!verifying.error.code && (
                <button type="button" className="button" onClick={verifying.run}>Try again</button>
              )}
              <button type="button" className="button button-quiet" onClick={onNewLink}>
                Get a new link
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
            {verifying.busy ? 'Verifying…' : 'Verify email'}
          </button>
        )}
    </AuthPage>
  );
}

export function VerifyEmail() {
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
    <AuthPage title="Check your email">
      <p className="mb-6">
        If this address needs verifying, we’ll send a link. It expires after 24 hours and works
        once. Open it in this browser to go back to what you were doing.
      </p>
      {sent && (
        <p role="status" className="mb-6 font-semibold text-brand-deep">
          Request received. Check your inbox for a new link.
        </p>
      )}
      {previewToken && (
        <div className="mb-6">
          <PreviewEmail to={withNext('/verify-email', { email, token: previewToken })} />
        </div>
      )}
      <h2 className="mb-4 text-xl">Need another link?</h2>
      <AuthForm
        fields={['email']}
        initial={{ email }}
        submitLabel="Send a new link"
        busyLabel="Sending…"
        onSubmit={async (values) => setSent(await api.resendVerification(values))}
      />
    </AuthPage>
  );
}

export function ForgotPassword() {
  const { withNext } = useNext();
  const [sent, setSent] = useState(null);

  if (sent) {
    return (
      <AuthPage title="Check your email">
        <p role="status" className="mb-6">
          If an account uses this address, we’ll send a reset link. It expires after 30 minutes and
          works once.
        </p>
        {sent.previewToken && (
          <PreviewEmail to={withNext('/reset-password', { token: sent.previewToken })} />
        )}
      </AuthPage>
    );
  }
  return (
    <AuthPage title="Reset your password">
      <p className="mb-6">Enter your account’s email address to get a reset link.</p>
      <AuthForm
        fields={['email']}
        submitLabel="Send reset link"
        busyLabel="Sending…"
        onSubmit={async (values) => setSent(await api.forgotPassword(values))}
      />
    </AuthPage>
  );
}

export function ResetPassword() {
  const { setUser } = useSession();
  const { withNext } = useNext();
  const [params] = useSearchParams();
  const [done, setDone] = useState(false);
  const token = params.get('token');

  if (done) {
    return (
      <AuthPage title="Password changed">
        <p role="status" className="mb-6">
          You’ve been signed out on all devices. Sign in with your new password.
        </p>
        <Link className="button" to={withNext('/sign-in')}>Sign in</Link>
      </AuthPage>
    );
  }
  if (!token) return <Navigate to={withNext('/forgot-password')} replace />;
  return (
    <AuthPage title="Choose a new password">
      <PasswordNote />
      <AuthForm
        fields={['newPassword']}
        submitLabel="Change password"
        busyLabel="Changing password…"
        onSubmit={async ({ newPassword }) => {
          await api.resetPassword({ token, password: newPassword });
          setUser(await api.me());
          setDone(true);
        }}
      />
      <p className="mt-6">
        Link not working?{' '}
        <Link className="link" to={withNext('/forgot-password')}>Get a new one</Link>
      </p>
    </AuthPage>
  );
}
