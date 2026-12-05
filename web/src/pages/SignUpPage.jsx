import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext';
import { safeNextPath } from '../utils/safeNextPath';
import PasswordInput from '../components/PasswordInput';

const MODES = [
  { id: 'password', labelKey: 'auth.modePassword' },
  { id: 'emailOtp', labelKey: 'auth.modeEmailOtp' },
  { id: 'phoneOtp', labelKey: 'auth.modePhoneOtp' },
];

export default function SignUpPage() {
  const { t, i18n } = useTranslation();
  const { signUp, requestOtp, verifyOtp } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const next = searchParams.get('next') || '/dashboard';

  const [mode, setMode] = useState('password');
  const [step, setStep] = useState('details');
  const [form, setForm] = useState({
    firstName: '',
    lastName: '',
    email: '',
    password: '',
    phone: '',
    code: '',
  });
  const [devCode, setDevCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  function set(field) {
    return (e) => setForm((f) => ({ ...f, [field]: e.target.value }));
  }

  function switchMode(nextMode) {
    setMode(nextMode);
    setStep('details');
    setError('');
    setDevCode('');
    setForm((f) => ({ ...f, code: '', password: nextMode === 'password' ? f.password : '' }));
  }

  function goNext(path) {
    navigate(safeNextPath(path));
  }

  async function onPasswordSubmit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await signUp({
        firstName: form.firstName,
        lastName: form.lastName,
        email: form.email,
        password: form.password,
        phone: form.phone || undefined,
        locale: i18n.language,
        countryCode: 'ET',
      });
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
      const destination = mode === 'phoneOtp' ? form.phone : form.email;
      const data = await requestOtp({
        channel,
        destination,
        purpose: 'signup',
        firstName: form.firstName,
        lastName: form.lastName,
        locale: i18n.language,
        countryCode: 'ET',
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
      const destination = mode === 'phoneOtp' ? form.phone : form.email;
      await verifyOtp({
        channel,
        destination,
        code: form.code,
        purpose: 'signup',
        firstName: form.firstName,
        lastName: form.lastName,
        locale: i18n.language,
        countryCode: 'ET',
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
      <div className="container" style={{ maxWidth: 520 }}>
        <div className="panel">
          <h2>{t('auth.signUpTitle')}</h2>
          <p className="auth-lead">{t('auth.signUpLead')}</p>

          <div className="auth-mode-tabs" role="tablist" aria-label={t('auth.signUpMethods')}>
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
              <div className="form-row">
                <label>
                  {t('auth.firstName')}
                  <input value={form.firstName} onChange={set('firstName')} required />
                </label>
                <label>
                  {t('auth.lastName')}
                  <input value={form.lastName} onChange={set('lastName')} required />
                </label>
              </div>
              <label>
                {t('auth.email')}
                <input type="email" value={form.email} onChange={set('email')} required />
              </label>
              <label>
                {t('auth.password')}
                <PasswordInput
                  autoComplete="new-password"
                  minLength={8}
                  value={form.password}
                  onChange={set('password')}
                  required
                />
              </label>
              <label>
                {t('auth.phoneOptional')}
                <input value={form.phone} onChange={set('phone')} placeholder="+251…" />
              </label>
              {error && <p className="error">{error}</p>}
              <button className="btn btn-primary" type="submit" disabled={busy}>
                {busy ? t('auth.working') : t('auth.submitSignUp')}
              </button>
            </form>
          )}

          {mode !== 'password' && step === 'details' && (
            <form className="form-grid" onSubmit={onRequestOtp} style={{ marginTop: '1rem' }}>
              <div className="form-row">
                <label>
                  {t('auth.firstName')}
                  <input value={form.firstName} onChange={set('firstName')} required />
                </label>
                <label>
                  {t('auth.lastName')}
                  <input value={form.lastName} onChange={set('lastName')} required />
                </label>
              </div>
              {mode === 'emailOtp' ? (
                <label>
                  {t('auth.email')}
                  <input type="email" value={form.email} onChange={set('email')} required />
                </label>
              ) : (
                <label>
                  {t('auth.phoneRequired')}
                  <input
                    value={form.phone}
                    onChange={set('phone')}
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
                  destination: mode === 'phoneOtp' ? form.phone : form.email,
                })}
              </p>
              <label>
                {t('auth.otpCode')}
                <input
                  value={form.code}
                  onChange={set('code')}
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
                  setForm((f) => ({ ...f, code: '' }));
                  setDevCode('');
                  setError('');
                }}
              >
                {t('auth.back')}
              </button>
            </form>
          )}

          <p className="meta" style={{ marginTop: '1rem' }}>
            {t('auth.haveAccount')}{' '}
            <Link to={`/signin?next=${encodeURIComponent(next)}`}>{t('nav.signIn')}</Link>
          </p>
        </div>
      </div>
    </section>
  );
}
