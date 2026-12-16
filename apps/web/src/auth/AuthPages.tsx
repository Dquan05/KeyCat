import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import { TbBrandGoogle } from 'react-icons/tb';
import {
  Link,
  Navigate,
  useLocation,
  useNavigate,
  useSearchParams,
} from 'react-router';
import type { Session } from '../RequireSession';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { useToast } from '../components/ui/Toast';
import { useT } from '../Locale';
import {
  apiRequest,
  authMessage,
  changePassword,
  forgotPassword,
  login,
  register,
  resendVerification,
  resetPassword,
  verifyEmail,
  type Account,
} from './auth-api';

function Notice({
  message,
  error = false,
}: {
  message: string;
  error?: boolean;
}) {
  return (
    <p
      className={error ? 'notice notice-error' : 'notice'}
      role={error ? 'alert' : 'status'}
    >
      {message}
    </p>
  );
}

function AuthSplitLayout({
  title,
  children,
  footer,
  admin = false,
}: {
  eyebrow?: string;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  admin?: boolean;
}) {
  if (admin)
    return (
      <section className="kc-admin-auth">
        <div className="kc-auth-card">
          <img src="/brand/logo-tron.png" width="48" height="48" alt="KeyCat" />
          <h1>{title}</h1>
          {children}
          {footer && <div className="kc-auth-footer">{footer}</div>}
        </div>
      </section>
    );

  return (
    <section className="kc-auth-split">
      {/* Left 50%: Full-Bleed Illustration + Minimal Brand at Top-Left */}
      <div className="kc-auth-brand">
        <img
          src="/brand/auth-bg.png"
          alt=""
          className="kc-auth-brand__bg"
          aria-hidden="true"
        />
        <Link to="/" className="kc-auth-corner-brand" aria-label="KeyCat">
          <img
            src="/brand/logo-tron.png"
            width="40"
            height="40"
            alt=""
            className="kc-auth-corner-logo"
          />
          <span className="kc-auth-corner-name">
            Key<span>Cat</span>
          </span>
        </Link>
      </div>

      {/* Right 50%: Clean Form Panel */}
      <div className="kc-auth-panel">
        <div className="kc-auth-card">
          <h1>{title}</h1>
          {children}
          {footer && <div className="kc-auth-footer">{footer}</div>}
        </div>
      </div>
    </section>
  );
}

function GoogleQuickLoginButton() {
  const t = useT();
  return (
    <>
      <div className="kc-auth-divider">
        <span>{t('authOrDivider')}</span>
      </div>
      <Button variant="outline" asChild className="kc-google-btn w-full">
        <a href="/api/v1/auth/google">
          <TbBrandGoogle size={19} aria-hidden="true" />
          <span>{t('authContinueGmail')}</span>
        </a>
      </Button>
    </>
  );
}

export function LoginPage({
  onLogin,
  admin = false,
  session,
}: {
  onLogin: (user: Account) => void;
  admin?: boolean;
  session?: Session | null;
}) {
  const t = useT();
  const toast = useToast();
  const [params] = useSearchParams();
  const oauthError = admin ? null : params.get('oauthError');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const adminReturn: unknown = location.state?.adminReturn;
  const adminDestination =
    typeof adminReturn === 'string' &&
    /^\/admin(?:\/[a-z0-9-]+)*\/?(?:[?#].*)?$/i.test(adminReturn) &&
    !/^\/admin\/login(?:[/?#]|$)/i.test(adminReturn)
      ? adminReturn
      : '/admin';

  if (admin && session?.role === 'ADMIN')
    return <Navigate to={adminDestination} replace />;

  const displayError =
    error ||
    (oauthError === 'not_configured'
      ? t('authGoogleNotConfigured')
      : oauthError === 'link_required'
        ? t('authGoogleLinkRequired')
        : oauthError
          ? t('authGoogleFailed')
          : '');

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      const account = await login(identifier, password, admin);
      onLogin(account);
      toast.show({
        type: 'login',
        title: `Chào mừng trở lại, ${account.displayName || account.username}!`,
        desc: admin
          ? 'Phiên quản trị KeyCat đã sẵn sàng.'
          : 'Phiên luyện gõ KeyCat đã sẵn sàng.',
      });
      if (admin) {
        navigate(adminDestination, { replace: true });
        return;
      }
      const duelInvite: unknown = location.state?.duelInvite;
      if (typeof duelInvite === 'string' && /^[a-f0-9]{10}$/i.test(duelInvite)) {
        navigate(`/duels?invite=${duelInvite}`, { replace: true });
        return;
      }
      const exploreReturn: unknown = location.state?.exploreReturn;
      navigate(
        typeof exploreReturn === 'string' &&
          /^\/explore\/[a-z0-9-]+$/i.test(exploreReturn)
          ? exploreReturn
          : '/dashboard',
      );
    } catch (reason) {
      setError(authMessage(reason));
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthSplitLayout
      admin={admin}
      eyebrow={t('account')}
      title={t(admin ? 'adminLogin' : 'login')}
      footer={
        <>
          {admin ? (
            <Link to="/login">{t('memberLogin')}</Link>
          ) : (
            <Link to="/register">{t('createAccount')}</Link>
          )}
          <span aria-hidden="true">·</span>
          <Link to="/forgot-password">{t('forgotPassword')}</Link>
        </>
      }
    >
      <form className="kc-auth-form" onSubmit={submit}>
        <label htmlFor="login-email">{t('loginIdentifier')}</label>
        <Input
          id="login-email"
          type="text"
          autoComplete="username"
          placeholder={t('loginIdentifierPlaceholder')}
          required
          value={identifier}
          onChange={(event) => setIdentifier(event.target.value)}
        />
        <label htmlFor="login-password">{t('loginPassword')}</label>
        <Input
          id="login-password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        {displayError && <Notice message={displayError} error />}
        <Button type="submit" variant="accent" disabled={loading}>
          {loading ? t('loading') : t(admin ? 'adminLoginSubmit' : 'login')}
        </Button>
      </form>
      {!admin && <GoogleQuickLoginButton />}
    </AuthSplitLayout>
  );
}

export function RegisterPage() {
  const t = useT();
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError('');
    setMessage('');
    setLoading(true);
    try {
      await register(email, username, password);
      setMessage(t('registeredNotice'));
    } catch (reason) {
      setError(authMessage(reason));
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthSplitLayout
      eyebrow={t('accountNew')}
      title={t('register')}
      footer={<Link to="/login">{t('haveAccount')}</Link>}
    >
      <form className="kc-auth-form" onSubmit={submit}>
        <label htmlFor="register-email">{t('email')}</label>
        <Input
          id="register-email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        <label htmlFor="register-username">{t('username')}</label>
        <Input
          id="register-username"
          autoComplete="username"
          required
          maxLength={80}
          value={username}
          onChange={(event) => setUsername(event.target.value)}
        />
        <label htmlFor="register-password">{t('passwordLength')}</label>
        <Input
          id="register-password"
          type="password"
          autoComplete="new-password"
          required
          minLength={15}
          maxLength={128}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        {error && <Notice message={error} error />}
        {message && <Notice message={message} />}
        <Button type="submit" variant="accent" disabled={loading}>
          {loading ? t('loading') : t('createAccount')}
        </Button>
      </form>
      <GoogleQuickLoginButton />
    </AuthSplitLayout>
  );
}

export function VerifyEmailPage() {
  const t = useT();
  const [params] = useSearchParams();
  const token = params.get('token');
  const started = useRef(false);
  const [state, setState] = useState<'loading' | 'success' | 'error'>(
    token ? 'loading' : 'error',
  );

  useEffect(() => {
    if (!token || started.current) return;
    started.current = true;
    void verifyEmail(token)
      .then(() => setState('success'))
      .catch(() => setState('error'));
    window.history.replaceState({}, '', '/verify-email');
  }, [token]);

  return (
    <AuthSplitLayout
      title={t('verifyEmail')}
      footer={
        <>
          <Link to="/resend-verification">{t('resendVerification')}</Link>
          <span>·</span>
          <Link to="/login">{t('login')}</Link>
        </>
      }
    >
      {state === 'loading' ? (
        <Notice message={t('verifying')} />
      ) : state === 'success' ? (
        <Notice message={t('verifiedNotice')} />
      ) : (
        <Notice message={t('invalidLink')} error />
      )}
    </AuthSplitLayout>
  );
}

export function ResendVerificationPage() {
  const t = useT();
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError('');
    setMessage('');
    setLoading(true);
    try {
      await resendVerification(email);
      setMessage(t('resendNotice'));
    } catch (reason) {
      setError(authMessage(reason));
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthSplitLayout
      title={t('resendVerification')}
      footer={<Link to="/login">{t('login')}</Link>}
    >
      <form className="kc-auth-form" onSubmit={submit}>
        <label htmlFor="resend-email">{t('email')}</label>
        <Input
          id="resend-email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        {error && <Notice message={error} error />}
        {message && <Notice message={message} />}
        <Button type="submit" variant="accent" disabled={loading}>
          {loading ? t('loading') : t('resendVerification')}
        </Button>
      </form>
    </AuthSplitLayout>
  );
}

export function ForgotPasswordPage() {
  const t = useT();
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError('');
    setMessage('');
    setLoading(true);
    try {
      await forgotPassword(email);
      setMessage(t('forgotNotice'));
    } catch (reason) {
      setError(authMessage(reason));
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthSplitLayout
      eyebrow={t('account')}
      title={t('forgotPasswordTitle')}
      footer={<Link to="/login">{t('login')}</Link>}
    >
      <form className="kc-auth-form" onSubmit={submit}>
        <label htmlFor="forgot-email">{t('email')}</label>
        <Input
          id="forgot-email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        {error && <Notice message={error} error />}
        {message && <Notice message={message} />}
        <Button type="submit" variant="accent" disabled={loading}>
          {loading ? t('loading') : t('sendLink')}
        </Button>
      </form>
    </AuthSplitLayout>
  );
}

export function ResetPasswordPage() {
  const t = useT();
  const [params] = useSearchParams();
  const [token] = useState(() => params.get('token'));
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (token) window.history.replaceState({}, '', '/reset-password');
  }, [token]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!token) return;
    setError('');
    setLoading(true);
    try {
      await resetPassword(token, password);
      setMessage(t('resetNotice'));
      navigate('/reset-password', { replace: true });
    } catch (reason) {
      setError(authMessage(reason));
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthSplitLayout
      title={t('resetPasswordTitle')}
      footer={
        <>
          <Link to="/forgot-password">{t('newLink')}</Link>
          <span>·</span>
          <Link to="/login">{t('login')}</Link>
        </>
      }
    >
      {!token && !message ? (
        <Notice message={t('invalidLink')} error />
      ) : (
        <form className="kc-auth-form" onSubmit={submit}>
          <label htmlFor="reset-password">{t('newPasswordLength')}</label>
          <Input
            id="reset-password"
            type="password"
            autoComplete="new-password"
            minLength={15}
            maxLength={128}
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            disabled={!!message}
          />
          {error && <Notice message={error} error />}
          {message && <Notice message={message} />}
          <Button
            type="submit"
            variant="accent"
            disabled={loading || !!message}
          >
            {loading ? t('loading') : t('password')}
          </Button>
        </form>
      )}
    </AuthSplitLayout>
  );
}

export function ChangePasswordPage() {
  const t = useT();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [hasPassword, setHasPassword] = useState<boolean>();
  const navigate = useNavigate();
  const toast = useToast();

  useEffect(() => {
    let active = true;
    apiRequest<Account>('/me')
      .then(({ data }) => {
        if (active) setHasPassword(data.hasPassword !== false);
      })
      .catch((cause) => {
        if (active) setError(authMessage(cause));
      });
    return () => {
      active = false;
    };
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      await changePassword(
        hasPassword ? currentPassword : undefined,
        newPassword,
      );
      toast.show({ type: 'success', title: t('passwordUpdated') });
      navigate('/profile');
    } catch (reason) {
      setError(authMessage(reason));
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="page narrow auth-page">
      <h1>{t(hasPassword === false ? 'setPassword' : 'password')}</h1>
      {hasPassword === undefined && !error && (
        <p role="status">{t('loading')}</p>
      )}
      <form className="card kc-modern-form" onSubmit={submit}>
        {hasPassword && (
          <>
            <label htmlFor="current-password">{t('currentPassword')}</label>
            <Input
              id="current-password"
              type="password"
              autoComplete="current-password"
              required
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
            />
          </>
        )}
        <label htmlFor="new-password">{t('newPasswordLength')}</label>
        <Input
          id="new-password"
          type="password"
          autoComplete="new-password"
          minLength={15}
          maxLength={128}
          required
          value={newPassword}
          onChange={(event) => setNewPassword(event.target.value)}
        />
        {error && <Notice message={error} error />}
        <Button
          type="submit"
          variant="accent"
          disabled={loading || hasPassword === undefined}
        >
          {loading
            ? t('loading')
            : t(hasPassword === false ? 'setPassword' : 'password')}
        </Button>
      </form>
    </section>
  );
}
