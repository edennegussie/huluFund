import { useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext';
import { safeNextPath } from '../utils/safeNextPath';
import PasswordInput from '../components/PasswordInput';

const MODES = [
  { id: 'password', labelKey: 'auth.modePassword' },
  { id: 'emailOtp', labelKey: 'auth.modeEmailOtp' },
  { id: 'phoneOtp', labelKey: 'auth.modePhoneOtp' },
];

export default function SignInPage() {
  const { t, i18n } = useTranslation();
  const { signIn, requestOtp, verifyOtp } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const next = searchParams.get('next') || '/dashboard';
  const justDeactivated = Boolean(location.state?.deactivated);

  const [mode, setMode] = useState('password');
  const [step, setStep] = useState('details');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [devCode, setDevCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  function switchMode(nextMode) {
    setMode(nextMode);
    setStep('details');
    setError('');
    setDevCode('');
    setCode('');
  }

  function goNext(path) {
    navigate(safeNextPath(path));
  }

  async function onPasswordSubmit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await signIn(email, password);
      goNext(next);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function onRequestOtp(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const channel = mode === 'phoneOtp' ? 'phone' : 'email';
      const destination = mode === 'phoneOtp' ? phone : email;
      const data = await requestOtp({
        channel,
        destination,
        purpose: 'signin',
        locale: i18n.language,
      });
      setDevCode(data.devCode || '');
      setStep('otp');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function onVerifyOtp(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const channel = mode === 'phoneOtp' ? 'phone' : 'email';
      const destination = mode === 'phoneOtp' ? phone : email;
      await verifyOtp({
        channel,
        destination,
        code,
        purpose: 'signin',
      });
      goNext(next);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="section">
      <div className="container" style={{ maxWidth: 440 }}>
        <div className="panel">
          <h2>{t('auth.signInTitle')}</h2>
          <p className="auth-lead">{t('auth.signInLead')}</p>
          {justDeactivated ? (
            <p className="success" role="status">
              {t('settings.deactivateDone')}
            </p>
          ) : null}

          <div className="auth-mode-tabs" role="tablist" aria-label={t('auth.signInMethods')}>
            {MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                role="tab"
                aria-selected={mode === m.id}
                className={`auth-mode-tab ${mode === m.id ? 'is-active' : ''}`}
                onClick={() => switchMode(m.id)}
              >
                {t(m.labelKey)}
              </button>
            ))}
          </div>

          {mode === 'password' && (
            <form className="form-grid" onSubmit={onPasswordSubmit} style={{ marginTop: '1rem' }}>
              <label>
                {t('auth.emailOrPhone')}
                <input
                  type="text"
                  inputMode="email"
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </label>
              <label>
                {t('auth.password')}
                <PasswordInput
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </label>
              {error && <p className="error">{error}</p>}
              <button className="btn btn-primary" type="submit" disabled={busy}>
                {busy ? t('auth.working') : t('auth.submitSignIn')}
              </button>
            </form>
          )}

          {mode !== 'password' && step === 'details' && (
            <form className="form-grid" onSubmit={onRequestOtp} style={{ marginTop: '1rem' }}>
              {mode === 'emailOtp' ? (
                <label>
                  {t('auth.email')}
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </label>
              ) : (
                <label>
                  {t('auth.phoneRequired')}
                  <input
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+2519…"
                    required
                  />
                </label>
              )}
              <p className="meta">{t(mode === 'emailOtp' ? 'auth.otpEmailHint' : 'auth.otpPhoneHint')}</p>
              {error && <p className="error">{error}</p>}
              <button className="btn btn-primary" type="submit" disabled={busy}>
                {busy ? t('auth.working') : t('auth.sendCode')}
              </button>
            </form>
          )}

          {mode !== 'password' && step === 'otp' && (
            <form className="form-grid" onSubmit={onVerifyOtp} style={{ marginTop: '1rem' }}>
              <p className="meta">
                {t('auth.codeSentTo', {
                  destination: mode === 'phoneOtp' ? phone : email,
                })}
              </p>
              <label>
                {t('auth.otpCode')}
                <input
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  placeholder="123456"
                  required
                />
              </label>
              {devCode ? (
                <p className="auth-dev-code">
                  {t('auth.devCode')}: <strong>{devCode}</strong>
                </p>
              ) : null}
              {error && <p className="error">{error}</p>}
              <button className="btn btn-primary" type="submit" disabled={busy}>
                {busy ? t('auth.working') : t('auth.verifyCode')}
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                disabled={busy}
                onClick={() => {
                  setStep('details');
                  setCode('');
                  setDevCode('');
                  setError('');
                }}
              >
                {t('auth.back')}
              </button>
            </form>
          )}

          <p className="meta" style={{ marginTop: '1rem' }}>
            {t('auth.needAccount')}{' '}
            <Link to={`/signup?next=${encodeURIComponent(next)}`}>{t('nav.signUp')}</Link>
          </p>
        </div>
      </div>
    </section>
  );
}
