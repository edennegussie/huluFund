import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import FetchSpinner from '../components/FetchSpinner';
import RefTag from '../components/RefTag';
import { RECEIVING_PLATFORMS, platformLabelKey } from '../utils/receivingPlatforms';

const LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'am', label: 'አማርኛ' },
  { code: 'om', label: 'Afaan Oromoo' },
];

function fieldError(err, fallback) {
  const first = err?.data?.errors?.[0];
  return first?.msg || err?.data?.error || err?.message || fallback;
}

export default function SettingsPage() {
  const { t, i18n } = useTranslation();
  const { user, kyc, loading, updateProfile, changePassword, deactivateAccount } = useAuth();
  const navigate = useNavigate();

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('');
  const [locale, setLocale] = useState('en');
  const [visibility, setVisibility] = useState('private');

  const [profileBusy, setProfileBusy] = useState(false);
  const [profileMsg, setProfileMsg] = useState('');
  const [profileError, setProfileError] = useState('');

  const [prefsBusy, setPrefsBusy] = useState(false);
  const [prefsMsg, setPrefsMsg] = useState('');
  const [prefsError, setPrefsError] = useState('');

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordMsg, setPasswordMsg] = useState('');
  const [passwordError, setPasswordError] = useState('');

  const [deactivateBusy, setDeactivateBusy] = useState(false);
  const [deactivateError, setDeactivateError] = useState('');

  const [receivingAccounts, setReceivingAccounts] = useState([]);
  const [receivingBusy, setReceivingBusy] = useState(false);
  const [receivingMsg, setReceivingMsg] = useState('');
  const [receivingError, setReceivingError] = useState('');
  const [receivingEditor, setReceivingEditor] = useState(null);

  useEffect(() => {
    if (!loading && !user) navigate('/signin');
  }, [user, loading, navigate]);

  useEffect(() => {
    if (!user) return;
    setFirstName(user.firstName || '');
    setLastName(user.lastName || '');
    setPhone(user.phone || '');
    setLocale(user.locale || i18n.language?.slice(0, 2) || 'en');
    setVisibility(user.profileVisibility || 'private');
  }, [user, i18n.language]);

  useEffect(() => {
    if (!user) return undefined;
    let cancelled = false;
    api('/api/me/receiving-accounts', { auth: true })
      .then((d) => {
        if (cancelled) return;
        setReceivingAccounts(d.accounts || []);
      })
      .catch(() => {
        if (!cancelled) setReceivingAccounts([]);
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  if (loading || !user) {
    return (
      <div className="site-page account-page">
        <section className="section">
          <div className="container account-shell">
            <FetchSpinner label={t('dashboard.loading')} className="fetch-spinner--block" />
          </div>
        </section>
      </div>
    );
  }

  const isVerified = Boolean(user?.isVerified);
  const hasPassword = user.hasPassword !== false;
  const kycStatus = kyc?.status || 'not_started';
  const verifyBadge = isVerified
    ? t('kyc.verified')
    : t(`kyc.${kycStatus}`, { defaultValue: kycStatus });

  async function saveProfile(e) {
    e.preventDefault();
    setProfileError('');
    setProfileMsg('');
    if (firstName.trim().length < 1 || lastName.trim().length < 1) {
      setProfileError(t('settings.errName'));
      return;
    }
    setProfileBusy(true);
    try {
      await updateProfile({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        phone: phone.trim(),
      });
      setProfileMsg(t('settings.saved'));
    } catch (err) {
      setProfileError(fieldError(err, t('settings.saveFailed')));
    } finally {
      setProfileBusy(false);
    }
  }

  async function savePreferences(e) {
    e.preventDefault();
    setPrefsError('');
    setPrefsMsg('');
    setPrefsBusy(true);
    try {
      await updateProfile({
        locale,
        profileVisibility: visibility,
      });
      i18n.changeLanguage(locale);
      localStorage.setItem('hulufund_locale', locale);
      setPrefsMsg(t('settings.saved'));
    } catch (err) {
      setPrefsError(fieldError(err, t('settings.saveFailed')));
    } finally {
      setPrefsBusy(false);
    }
  }

  async function savePassword(e) {
    e.preventDefault();
    setPasswordError('');
    setPasswordMsg('');
    if (newPassword.length < 8) {
      setPasswordError(t('settings.errPasswordLength'));
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError(t('settings.errPasswordMatch'));
      return;
    }
    setPasswordBusy(true);
    try {
      await changePassword(hasPassword ? currentPassword : '', newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordMsg(hasPassword ? t('settings.passwordChanged') : t('settings.passwordSet'));
    } catch (err) {
      setPasswordError(fieldError(err, t('settings.passwordFailed')));
    } finally {
      setPasswordBusy(false);
    }
  }

  const usedPlatforms = new Set(receivingAccounts.map((a) => a.platform));
  const availablePlatforms = RECEIVING_PLATFORMS.filter((p) => !usedPlatforms.has(p.id));

  function openAddReceiving() {
    setReceivingError('');
    setReceivingMsg('');
    setReceivingEditor({
      mode: 'add',
      platform: availablePlatforms[0]?.id || '',
      accountNumber: '',
    });
  }

  function openEditReceiving(account) {
    setReceivingError('');
    setReceivingMsg('');
    setReceivingEditor({
      mode: 'edit',
      platform: account.platform,
      accountNumber: account.accountNumber || '',
      id: account.id,
    });
  }

  function closeReceivingEditor() {
    setReceivingEditor(null);
  }

  async function saveReceivingEditor(e) {
    e.preventDefault();
    if (!receivingEditor?.platform) return;
    const accountNumber = String(receivingEditor.accountNumber || '').replace(/\s/g, '');
    if (accountNumber.length < 4) {
      setReceivingError(t('receiving.errAccountNumber'));
      return;
    }
    setReceivingBusy(true);
    setReceivingError('');
    setReceivingMsg('');
    try {
      const data = await api('/api/me/receiving-accounts', {
        method: 'PUT',
        auth: true,
        body: { platform: receivingEditor.platform, accountNumber },
      });
      setReceivingAccounts((prev) => {
        const next = prev.filter((a) => a.platform !== data.account.platform);
        return [...next, data.account].sort((a, b) => a.platform.localeCompare(b.platform));
      });
      setReceivingMsg(t('settings.saved'));
      setReceivingEditor(null);
    } catch (err) {
      setReceivingError(fieldError(err, t('settings.saveFailed')));
    } finally {
      setReceivingBusy(false);
    }
  }

  async function removeReceiving(account) {
    if (!window.confirm(t('receiving.removeConfirm', { platform: t(platformLabelKey(account.platform)) }))) {
      return;
    }
    setReceivingBusy(true);
    setReceivingError('');
    setReceivingMsg('');
    try {
      await api(`/api/me/receiving-accounts/${account.platform}`, {
        method: 'DELETE',
        auth: true,
      });
      setReceivingAccounts((prev) => prev.filter((a) => a.platform !== account.platform));
      setReceivingMsg(t('receiving.removed'));
      if (receivingEditor?.platform === account.platform) setReceivingEditor(null);
    } catch (err) {
      setReceivingError(fieldError(err, t('settings.saveFailed')));
    } finally {
      setReceivingBusy(false);
    }
  }

  async function onDeactivate() {
    if (!window.confirm(t('settings.deactivateConfirm'))) return;
    setDeactivateError('');
    setDeactivateBusy(true);
    try {
      await deactivateAccount();
      navigate('/signin', { replace: true, state: { deactivated: true } });
    } catch (err) {
      setDeactivateError(fieldError(err, t('settings.deactivateFailed')));
      setDeactivateBusy(false);
    }
  }

  return (
    <div className="site-page account-page settings-page">
      <section className="section">
        <div className="container account-shell">
          <header className="site-page-header">
            <h1 className="site-page-title">{t('settings.title')}</h1>
            <p className="section-lead">{t('settings.lead')}</p>
            <RefTag value={user?.ref} label={t('ref.account')} />
          </header>

          <section className="site-page-panel">
            <div className="site-page-panel-header">
              <p className="site-page-panel-label">{t('settings.accountLabel')}</p>
              <h2>{t('settings.personalTitle')}</h2>
              <p>{t('settings.personalLead')}</p>
            </div>
            <form className="settings-form" onSubmit={saveProfile}>
              <div className="settings-form-row">
                <label className="create-field">
                  <span>{t('auth.firstName')}</span>
                  <input
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    autoComplete="given-name"
                    required
                    maxLength={100}
                  />
                </label>
                <label className="create-field">
                  <span>{t('auth.lastName')}</span>
                  <input
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    autoComplete="family-name"
                    required
                    maxLength={100}
                  />
                </label>
              </div>
              <label className="create-field">
                <span>{t('auth.email')}</span>
                <input value={user.email || ''} readOnly disabled />
              </label>
              <label className="create-field">
                <span>{t('auth.phoneOptional')}</span>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  autoComplete="tel"
                  placeholder="+2519…"
                  maxLength={40}
                />
              </label>
              {profileError ? <p className="error">{profileError}</p> : null}
              {profileMsg ? <p className="settings-success">{profileMsg}</p> : null}
              <div className="site-page-cta">
                <button type="submit" className="btn btn-outline" disabled={profileBusy}>
                  {profileBusy ? t('settings.saving') : t('settings.saveChanges')}
                </button>
                <Link to="/profile" className="btn btn-ghost">
                  {t('accountMenu.profile')}
                </Link>
              </div>
            </form>

            <div className="settings-deactivate-block">
              <h3 className="settings-deactivate-heading">{t('settings.deactivateTitle')}</h3>
              <p className="meta">{t('settings.deactivateLead')}</p>
              {deactivateError ? <p className="error">{deactivateError}</p> : null}
              <div className="site-page-cta">
                <button
                  type="button"
                  className="btn btn-ghost settings-deactivate-btn"
                  disabled={deactivateBusy}
                  onClick={onDeactivate}
                >
                  {deactivateBusy ? t('settings.deactivateBusy') : t('settings.deactivateAction')}
                </button>
              </div>
            </div>
          </section>

          <section className="site-page-panel">
            <div className="site-page-panel-header">
              <p className="site-page-panel-label">{t('receiving.settingsLabel')}</p>
              <h2>{t('receiving.settingsTitle')}</h2>
              <p>{t('receiving.settingsLead')}</p>
            </div>

            <div className="receiving-address-book">
              <div className="receiving-address-layout">
                <div className="receiving-address-existing">
                  {receivingAccounts.length > 0 ? (
                    <div className="receiving-address-grid">
                      {receivingAccounts.map((account) => {
                        const editingThis =
                          receivingEditor?.mode === 'edit' &&
                          receivingEditor.platform === account.platform;
                        if (editingThis) return null;
                        return (
                          <article key={account.id} className="receiving-address-card">
                            <div className="receiving-address-card-body">
                              <strong>{t(platformLabelKey(account.platform))}</strong>
                              <p>{account.accountNumber || account.accountNumberMasked}</p>
                              <p className="meta">
                                {t('receiving.accountEndsIn', {
                                  last4:
                                    account.accountLast4 ||
                                    String(account.accountNumber || '').slice(-4),
                                })}
                              </p>
                            </div>
                            <div className="receiving-address-card-actions">
                              <button type="button" onClick={() => openEditReceiving(account)}>
                                {t('receiving.edit')}
                              </button>
                              <span aria-hidden>|</span>
                              <button
                                type="button"
                                onClick={() => removeReceiving(account)}
                                disabled={receivingBusy}
                              >
                                {t('receiving.remove')}
                              </button>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  ) : null}
                </div>

                <div className="receiving-address-side">
                  {receivingEditor ? (
                    <form
                      className="receiving-address-editor settings-form"
                      onSubmit={saveReceivingEditor}
                    >
                      <h3>
                        {receivingEditor.mode === 'edit'
                          ? t('receiving.editAccount')
                          : t('receiving.addAccount')}
                      </h3>
                      <label className="create-field">
                        <span>{t('receiving.platform')}</span>
                        <select
                          value={receivingEditor.platform}
                          disabled={receivingEditor.mode === 'edit'}
                          onChange={(e) =>
                            setReceivingEditor((prev) => ({ ...prev, platform: e.target.value }))
                          }
                          required
                        >
                          {(receivingEditor.mode === 'edit'
                            ? RECEIVING_PLATFORMS.filter((p) => p.id === receivingEditor.platform)
                            : availablePlatforms
                          ).map((p) => (
                            <option key={p.id} value={p.id}>
                              {t(p.labelKey)}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="create-field">
                        <span>{t('receiving.accountNumber')}</span>
                        <input
                          type="text"
                          inputMode="numeric"
                          autoComplete="off"
                          value={receivingEditor.accountNumber}
                          placeholder={t('receiving.accountPlaceholder')}
                          onChange={(e) =>
                            setReceivingEditor((prev) => ({
                              ...prev,
                              accountNumber: e.target.value,
                            }))
                          }
                          required
                        />
                      </label>
                      <div className="receiving-address-editor-actions">
                        <button type="submit" className="btn btn-outline" disabled={receivingBusy}>
                          {receivingBusy ? t('settings.saving') : t('settings.saveChanges')}
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost"
                          onClick={closeReceivingEditor}
                          disabled={receivingBusy}
                        >
                          {t('manage.cancel')}
                        </button>
                      </div>
                    </form>
                  ) : (
                    <button
                      type="button"
                      className="receiving-address-add"
                      onClick={openAddReceiving}
                      disabled={receivingBusy || availablePlatforms.length === 0}
                    >
                      <span className="receiving-address-add-plus" aria-hidden>
                        +
                      </span>
                      <span>{t('receiving.addAccount')}</span>
                    </button>
                  )}
                </div>
              </div>

              {receivingError ? <p className="error">{receivingError}</p> : null}
              {receivingMsg ? <p className="settings-success">{receivingMsg}</p> : null}
            </div>
          </section>

          <section className="site-page-panel">
            <div className="site-page-panel-header">
              <p className="site-page-panel-label">{t('settings.prefsLabel')}</p>
              <h2>{t('settings.prefsTitle')}</h2>
              <p>{t('settings.prefsLead')}</p>
            </div>
            <form className="settings-form" onSubmit={savePreferences}>
              <label className="create-field">
                <span>{t('nav.language')}</span>
                <select value={locale} onChange={(e) => setLocale(e.target.value)}>
                  {LANGUAGES.map((lang) => (
                    <option key={lang.code} value={lang.code}>
                      {lang.label}
                    </option>
                  ))}
                </select>
              </label>
              <fieldset className="settings-visibility">
                <legend>{t('settings.visibilityTitle')}</legend>
                <label className="settings-radio">
                  <input
                    type="radio"
                    name="visibility"
                    value="private"
                    checked={visibility === 'private'}
                    onChange={() => setVisibility('private')}
                  />
                  <span>
                    <strong>{t('settings.visibilityPrivate')}</strong>
                    <span className="meta">{t('settings.visibilityPrivateHelp')}</span>
                  </span>
                </label>
                <label className="settings-radio">
                  <input
                    type="radio"
                    name="visibility"
                    value="public"
                    checked={visibility === 'public'}
                    onChange={() => setVisibility('public')}
                  />
                  <span>
                    <strong>{t('settings.visibilityPublic')}</strong>
                    <span className="meta">{t('settings.visibilityPublicHelp')}</span>
                  </span>
                </label>
              </fieldset>
              {prefsError ? <p className="error">{prefsError}</p> : null}
              {prefsMsg ? <p className="settings-success">{prefsMsg}</p> : null}
              <div className="site-page-cta">
                <button type="submit" className="btn btn-outline" disabled={prefsBusy}>
                  {prefsBusy ? t('settings.saving') : t('settings.saveChanges')}
                </button>
              </div>
            </form>
          </section>

          <section className="site-page-panel">
            <div className="site-page-panel-header">
              <p className="site-page-panel-label">{t('settings.securityLabel')}</p>
              <h2>{hasPassword ? t('settings.passwordTitle') : t('settings.setPasswordTitle')}</h2>
              <p>
                {hasPassword
                  ? t('settings.passwordLead')
                  : user.email
                    ? t('settings.setPasswordLeadEmail', { email: user.email })
                    : t('settings.setPasswordLeadPhone', { phone: user.phone || '' })}
              </p>
            </div>
            <form className="settings-form" onSubmit={savePassword}>
              {hasPassword ? (
                <label className="create-field">
                  <span>{t('settings.currentPassword')}</span>
                  <input
                    type="password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    autoComplete="current-password"
                    required
                  />
                </label>
              ) : null}
              <div className="settings-form-row">
                <label className="create-field">
                  <span>{t('settings.newPassword')}</span>
                  <input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    autoComplete="new-password"
                    required
                    minLength={8}
                  />
                </label>
                <label className="create-field">
                  <span>{t('settings.confirmPassword')}</span>
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    autoComplete="new-password"
                    required
                    minLength={8}
                  />
                </label>
              </div>
              {passwordError ? <p className="error">{passwordError}</p> : null}
              {passwordMsg ? <p className="settings-success">{passwordMsg}</p> : null}
              <div className="site-page-cta">
                <button type="submit" className="btn btn-outline" disabled={passwordBusy}>
                  {passwordBusy
                    ? t('settings.saving')
                    : hasPassword
                      ? t('settings.updatePassword')
                      : t('settings.setPassword')}
                </button>
              </div>
            </form>
          </section>

          <section className="site-page-panel">
            <div className="site-page-panel-header">
              <p className="site-page-panel-label">{t('settings.verifyLabel')}</p>
              <h2>{t('kyc.title')}</h2>
              <p>{t('settings.verifyLead')}</p>
            </div>
            <div className="settings-kyc-row">
              <span className="badge">{verifyBadge}</span>
              <Link to="/kyc" className="btn btn-secondary">
                {isVerified ? t('settings.viewVerification') : t('settings.startVerification')}
              </Link>
            </div>
          </section>

        </div>
      </section>
    </div>
  );
}
