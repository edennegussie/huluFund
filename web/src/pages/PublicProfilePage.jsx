import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api, mediaUrl } from '../api/client';
import { useAuth } from '../context/AuthContext';
import FundraiserCard from '../components/FundraiserCard';
import FetchSpinner from '../components/FetchSpinner';

export default function PublicProfilePage() {
  const { userId } = useParams();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const [profile, setProfile] = useState(null);
  const [fundraisers, setFundraisers] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!userId) return undefined;
    let cancelled = false;
    setLoading(true);
    setError('');

    Promise.all([
      api(`/api/auth/profiles/${userId}`),
      api(`/api/fundraisers?organizerId=${encodeURIComponent(userId)}&status=active&limit=24`),
    ])
      .then(([profileRes, fundraisersRes]) => {
        if (cancelled) return;
        setProfile(profileRes.profile);
        setFundraisers(fundraisersRes.fundraisers || []);
      })
      .catch((e) => {
        if (!cancelled) setError(e.message || t('profile.loadError'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [userId, t]);

  if (!authLoading && user?.id && user.id === userId) {
    return <Navigate to="/profile" replace />;
  }

  if (loading || authLoading) {
    return (
      <div className="site-page">
        <section className="section">
          <div className="container">
            <FetchSpinner label={t('dashboard.loading')} className="fetch-spinner--block" />
          </div>
        </section>
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="site-page">
        <section className="section">
          <div className="container">
            <p className="error">{error || t('profile.notFound')}</p>
            <div className="site-page-cta">
              <Link to="/donate" className="btn btn-secondary">
                {t('nav.donate')}
              </Link>
            </div>
          </div>
        </section>
      </div>
    );
  }

  const displayName = [profile.firstName, profile.lastName].filter(Boolean).join(' ').trim();
  const initial = (profile.firstName?.[0] || displayName?.[0] || 'H').toUpperCase();
  const avatarSrc = mediaUrl(profile.avatarUrl);
  const sinceYear = profile.createdAt ? new Date(profile.createdAt).getFullYear() : null;

  function messageUser() {
    const next = `/messages?to=${encodeURIComponent(userId)}`;
    if (!user) {
      navigate(`/signin?next=${encodeURIComponent(next)}`);
      return;
    }
    navigate(next);
  }

  return (
    <div className="site-page public-profile-page">
      <section className="section">
        <div className="container profile-page-inner">
          <header className="site-page-header">
            <h1 className="site-page-title">{t('accountMenu.profile')}</h1>
            <p className="section-lead">{t('profile.publicLead')}</p>
          </header>

          <div className="profile-identity">
            <div className="profile-identity-main">
              <div className="profile-avatar" aria-hidden>
                {avatarSrc ? <img src={avatarSrc} alt="" /> : <span>{initial}</span>}
              </div>
              <div className="profile-identity-copy">
                <h2 className="profile-name">{displayName || t('fundraiser.organizerRole')}</h2>
                <p className="meta">
                  {t('fundraiser.organizerRole')}
                  {profile.isVerified ? (
                    <span className="organizer-verified"> · {t('fundraiser.verifiedOrganizer')}</span>
                  ) : null}
                  {sinceYear ? ` · ${t('fundraiser.organizingSince', { year: sinceYear })}` : ''}
                </p>
              </div>
            </div>
            <div className="profile-identity-actions">
              <button type="button" className="btn btn-outline" onClick={messageUser}>
                {t('profile.message')}
              </button>
            </div>
          </div>

          {profile.bio ? (
            <section className="profile-section">
              <h2 className="profile-section-title">{t('profile.about')}</h2>
              <div className="site-page-prose">
                <p>{profile.bio}</p>
              </div>
            </section>
          ) : null}

          <section className="site-page-block">
            <h2 className="fundraiser-section-title">{t('search.tabs.fundraisers')}</h2>
            {fundraisers.length ? (
              <div className="fundraiser-grid">
                {fundraisers.map((c) => (
                  <FundraiserCard key={c.id} fundraiser={c} />
                ))}
              </div>
            ) : (
              <div className="site-page-empty">
                <p>{t('profile.noPublicFundraisers')}</p>
                <div className="site-page-cta">
                  <Link to="/donate" className="btn btn-secondary">
                    {t('nav.donate')}
                  </Link>
                </div>
              </div>
            )}
          </section>
        </div>
      </section>
    </div>
  );
}
