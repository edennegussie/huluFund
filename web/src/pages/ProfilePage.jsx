import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { mediaUrl } from '../api/client';
import { useAuth } from '../context/AuthContext';
import AvatarEditor from '../components/AvatarEditor';
import FetchSpinner from '../components/FetchSpinner';

export default function ProfilePage() {
  const { t } = useTranslation();
  const { user, loading, updateProfile } = useAuth();
  const navigate = useNavigate();
  const [photoOpen, setPhotoOpen] = useState(false);
  const [tab, setTab] = useState('activity');
  const [privacyTipOpen, setPrivacyTipOpen] = useState(false);
  const [introOpen, setIntroOpen] = useState(false);
  const [introDraft, setIntroDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!loading && !user) navigate('/signin');
  }, [user, loading, navigate]);

  useEffect(() => {
    if (user) setIntroDraft(user.bio || '');
  }, [user]);

  const displayName = user ? `${user.firstName || ''} ${user.lastName || ''}`.trim() : '';
  const initial = (user?.firstName?.[0] || displayName?.[0] || 'H').toUpperCase();
  const avatarSrc = mediaUrl(user?.avatarUrl);
  const isPrivate = (user?.profileVisibility || 'private') === 'private';

  const setupSteps = useMemo(() => {
    if (!user) return { done: 0, total: 2 };
    const checks = [Boolean(user.avatarUrl), Boolean(user.bio?.trim())];
    return { done: checks.filter(Boolean).length, total: checks.length };
  }, [user]);

  const progressPct = setupSteps.total ? (setupSteps.done / setupSteps.total) * 100 : 0;
  const setupComplete = setupSteps.done >= setupSteps.total;

  async function toggleVisibility() {
    setError('');
    setSaving(true);
    try {
      await updateProfile({ profileVisibility: isPrivate ? 'public' : 'private' });
    } catch (err) {
      setError(err.message || t('profile.saveError'));
    } finally {
      setSaving(false);
    }
  }

  async function saveIntro(e) {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      await updateProfile({ bio: introDraft.trim() });
      setIntroOpen(false);
    } catch (err) {
      setError(err.message || t('profile.saveError'));
    } finally {
      setSaving(false);
    }
  }

  async function shareProfile() {
    const url = `${window.location.origin}/profile/${user.id}`;
    try {
      await navigator.clipboard.writeText(url);
      setShareCopied(true);
      window.setTimeout(() => setShareCopied(false), 2000);
    } catch {
      setError(t('profile.shareError'));
    }
  }

  if (loading || !user) {
    return (
      <div className="site-page account-page profile-page">
        <section className="section">
          <div className="container account-shell">
            <FetchSpinner label={t('dashboard.loading')} className="fetch-spinner--block" />
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="site-page account-page profile-page">
      <section className="section">
        <div className="container account-shell profile-page-inner">
          <header className="site-page-header">
            <h1 className="site-page-title">{t('accountMenu.profile')}</h1>
            <p className="section-lead">{t('profile.lead')}</p>
          </header>

          <div className="profile-identity">
            <div className="profile-identity-main">
              <div className="profile-avatar" aria-hidden>
                {avatarSrc ? <img src={avatarSrc} alt="" /> : <span>{initial}</span>}
              </div>
              <div className="profile-identity-copy">
                <h2 className="profile-name">{displayName || t('fundraiser.organizerRole')}</h2>
                <p className="meta profile-email-line">{user.email || user.phone}</p>
              </div>
            </div>

            <div className="profile-identity-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setPhotoOpen(true)}>
                {t('profile.editPhoto')}
              </button>
              <button type="button" className="btn btn-outline" onClick={shareProfile}>
                {shareCopied ? t('profile.shareCopied') : t('profile.share')}
              </button>
            </div>
          </div>

          {error ? <p className="error profile-error">{error}</p> : null}

          <div className="profile-privacy-row">
            <span className="profile-privacy-icon" aria-hidden>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.7" />
                <path
                  d="M3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18"
                  stroke="currentColor"
                  strokeWidth="1.5"
                />
              </svg>
            </span>
            <p className="profile-privacy-copy">
              {isPrivate ? t('profile.privateLabel') : t('profile.publicLabel')}{' '}
              <button
                type="button"
                className="profile-visibility-link"
                onClick={toggleVisibility}
                disabled={saving}
              >
                {t('profile.changeVisibility')}
              </button>
            </p>
            <button
              type="button"
              className="profile-info-btn"
              aria-expanded={privacyTipOpen}
              aria-label={t('profile.privacyTip')}
              onClick={() => setPrivacyTipOpen((v) => !v)}
            >
              i
            </button>
          </div>
          {privacyTipOpen ? (
            <p className="profile-privacy-tip" role="status">
              {t('profile.privacyTip')}
            </p>
          ) : null}

          {!setupComplete ? (
            <div className="site-page-callout profile-setup-callout">
              <div
                className="profile-setup-ring"
                style={{ '--progress': `${progressPct}%` }}
                aria-label={`${setupSteps.done}/${setupSteps.total}`}
              >
                <span>
                  {setupSteps.done}/{setupSteps.total}
                </span>
              </div>
              <div className="profile-setup-copy">
                <h2>{t('profile.setupTitle')}</h2>
                <p>{t('profile.setupCta')}</p>
              </div>
            </div>
          ) : null}

          <section className="profile-section">
            <h2 className="profile-section-title">{t('profile.careAbout')}</h2>
            {user.bio?.trim() ? (
              <div className="site-page-prose">
                <p className="profile-bio-text">{user.bio}</p>
              </div>
            ) : (
              <p className="meta">{t('profile.careAboutEmpty')}</p>
            )}
            <div className="profile-section-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setIntroOpen(true)}>
                {user.bio?.trim() ? t('profile.editIntro') : t('profile.addIntro')}
              </button>
            </div>
          </section>

          <section className="profile-section">
            <h2 className="profile-section-title">{t('profile.featured')}</h2>
            <p className="meta">{t('profile.featuredEmpty')}</p>
            <div className="profile-section-actions">
              <Link to="/my-fundraisers" className="btn btn-outline">
                {t('accountMenu.fundraisers')}
              </Link>
            </div>
          </section>

          <div className="profile-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'activity'}
              className={`profile-tab${tab === 'activity' ? ' is-active' : ''}`}
              onClick={() => setTab('activity')}
            >
              {t('profile.activity')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'about'}
              className={`profile-tab${tab === 'about' ? ' is-active' : ''}`}
              onClick={() => setTab('about')}
            >
              {t('profile.about')}
            </button>
          </div>

          <div className="profile-tab-panel">
            {tab === 'activity' ? (
              <div className="site-page-empty">
                <p>{t('profile.activityEmpty')}</p>
              </div>
            ) : (
              <div className="profile-about-panel">
                <p>
                  <span className="meta">{t('profile.email')}</span>
                  <br />
                  <strong>{user.email || user.phone}</strong>
                </p>
                {user.bio?.trim() ? <p>{user.bio}</p> : null}
                <p className="meta">
                  {isPrivate ? t('profile.privateLabel') : t('profile.publicLabel')}
                </p>
              </div>
            )}
          </div>
        </div>
      </section>

      <AvatarEditor
        open={photoOpen}
        currentUrl={user.avatarUrl}
        initial={initial}
        onClose={() => setPhotoOpen(false)}
        onSave={(avatarUrl) => updateProfile({ avatarUrl })}
      />

      {introOpen ? (
        <div
          className="hf-report-backdrop"
          role="presentation"
          onClick={() => setIntroOpen(false)}
        >
          <div
            className="hf-report-dialog profile-intro-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="intro-title"
            onClick={(e) => e.stopPropagation()}
          >
            <header className="hf-report-header">
              <h2 id="intro-title" className="hf-report-title">
                {user.bio?.trim() ? t('profile.editIntro') : t('profile.addIntro')}
              </h2>
              <button
                type="button"
                className="hf-report-close"
                onClick={() => setIntroOpen(false)}
                aria-label={t('share.close')}
              >
                ×
              </button>
            </header>
            <form className="hf-report-body profile-intro-form" onSubmit={saveIntro}>
              <textarea
                value={introDraft}
                onChange={(e) => setIntroDraft(e.target.value)}
                rows={5}
                maxLength={2000}
                placeholder={t('profile.introPlaceholder')}
              />
              <div className="profile-intro-actions">
                <button type="button" className="btn btn-ghost" onClick={() => setIntroOpen(false)}>
                  {t('profile.cancel')}
                </button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {t('profile.save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
