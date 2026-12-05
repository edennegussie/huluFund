import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api, mediaUrl } from '../api/client';
import { useAuth } from '../context/AuthContext';
import FundraiserCard from '../components/FundraiserCard';
import FetchSpinner from '../components/FetchSpinner';
import { money } from '../utils/money';
import { timeAgo } from '../utils/timeAgo';

const PLACEHOLDER =
  'https://images.pexels.com/photos/39539369/pexels-photo-39539369.jpeg?auto=compress&cs=tinysrgb&w=240&h=240';

export default function DashboardPage() {
  const { t } = useTranslation();
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const [donations, setDonations] = useState([]);
  const [myFundraisers, setMyFundraisers] = useState([]);
  const [suggested, setSuggested] = useState([]);
  const [fetching, setFetching] = useState(true);

  useEffect(() => {
    if (!loading && !user) navigate('/signin');
  }, [user, loading, navigate]);

  useEffect(() => {
    if (!user) return;
    setFetching(true);
    Promise.all([
      api('/api/donations/mine', { auth: true })
        .then((d) => d.donations || [])
        .catch(() => []),
      api('/api/fundraisers/mine', { auth: true })
        .then((d) => d.fundraisers || [])
        .catch(() => []),
      api('/api/fundraisers?limit=12&status=active')
        .then((d) => d.fundraisers || [])
        .catch(() => []),
    ])
      .then(([mineDonations, mineFundraisers, active]) => {
        setDonations(mineDonations);
        setMyFundraisers(mineFundraisers || []);
        const donatedFundraiserIds = new Set(
          mineDonations.map((d) => d.fundraiserId).filter(Boolean)
        );
        setSuggested(
          active
            .filter(
              (c) =>
                !c.deletedAt &&
                !donatedFundraiserIds.has(c.id) &&
                c.organizerId !== user.id
            )
            .slice(0, 6)
        );
      })
      .finally(() => setFetching(false));
  }, [user]);

  const activities = useMemo(
    () =>
      donations
        .filter((d) => d.status === 'succeeded')
        .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
        .slice(0, 8),
    [donations]
  );

  const fundraiserPreview = useMemo(
    () =>
      [...myFundraisers]
        .filter((c) => !c.deletedAt)
        .sort((a, b) => new Date(b.updatedAt || b.createdAt || 0) - new Date(a.updatedAt || a.createdAt || 0))
        .slice(0, 6),
    [myFundraisers]
  );

  if (loading || !user) {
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

  return (
    <div className="site-page">
      <section className="section">
        <div className="container">
          <header className="site-page-header">
            <h1 className="site-page-title">{t('dashboard.title')}</h1>
            <p className="section-lead">{t('dashboard.lead')}</p>
            <div className="site-page-cta dashboard-home-actions">
              <Link to="/start" className="btn btn-primary">
                {t('dashboard.startFundraising')}
              </Link>
              <Link to="/donate" className="btn btn-secondary">
                {t('dashboard.exploreFundraisers')}
              </Link>
            </div>
          </header>

          {fetching ? (
            <FetchSpinner label={t('dashboard.loading')} />
          ) : (
            <div className="site-page-sections">
              <section className="site-page-block hub-list-section">
                <h2>{t('dashboard.yourFundraisers')}</h2>
                {fundraiserPreview.length === 0 ? (
                  <div className="site-page-empty">
                    <p>{t('dashboard.yourFundraisersEmpty')}</p>
                    <div className="site-page-cta">
                      <Link to="/start" className="btn btn-primary">
                        {t('dashboard.startFundraising')}
                      </Link>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="hub-list">
                      {fundraiserPreview.map((c) => {
                        const cover = mediaUrl(c.coverImageUrl) || PLACEHOLDER;
                        const isDraft = c.status === 'draft';
                        const meta = isDraft
                          ? t('myFundraisers.createdAgo', { time: timeAgo(c.createdAt, t) })
                          : t('myFundraisers.raisedMeta', {
                              raised: money(c.amountRaised, c.currency),
                              goal: money(c.goalAmount, c.currency),
                            });
                        return (
                          <article key={c.id} className="hub-list-card">
                            <div className="hub-list-thumb">
                              <img src={cover} alt="" />
                            </div>
                            <div className="hub-list-body">
                              <h3>{c.title || t('myFundraisers.untitled')}</h3>
                              <p>{meta}</p>
                            </div>
                            <Link
                              to={`/fundraisers/${c.slug}`}
                              className="btn hub-list-action-btn"
                            >
                              {isDraft
                                ? t('myFundraisers.finishDraft')
                                : t('myFundraisers.view')}
                            </Link>
                          </article>
                        );
                      })}
                    </div>
                    <div className="hub-list-foot">
                      <Link to="/my-fundraisers" className="text-link">
                        {t('dashboard.seeAllFundraisers')} →
                      </Link>
                    </div>
                  </>
                )}
              </section>

              <section className="site-page-block hub-list-section">
                <h2>{t('activity.recent')}</h2>
                {activities.length === 0 ? (
                  <div className="site-page-empty">
                    <p>{t('activity.empty')}</p>
                    <div className="site-page-cta">
                      <Link to="/donate" className="btn btn-ghost">
                        {t('dashboard.exploreFundraisers')}
                      </Link>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="hub-list">
                      {activities.map((d) => {
                        const cover = mediaUrl(d.fundraiserCoverImageUrl) || PLACEHOLDER;
                        const amountLabel = money(d.amount, d.currency);
                        return (
                          <article key={d.id} className="hub-list-card impact-card">
                            <div className="hub-list-thumb">
                              <img src={cover} alt="" />
                            </div>
                            <div className="hub-list-body">
                              <h3>{d.fundraiserTitle || t('myDonations.untitled')}</h3>
                              <p className="impact-you-gave">
                                {t('activity.donated', { amount: amountLabel })}
                              </p>
                              <p className="impact-meta">{timeAgo(d.createdAt, t)}</p>
                            </div>
                            <div className="impact-side">
                              <p className="impact-side-amount">{amountLabel}</p>
                              {d.fundraiserSlug ? (
                                <Link
                                  to={`/fundraisers/${d.fundraiserSlug}`}
                                  className="btn btn-ghost hub-list-action-btn"
                                >
                                  {t('myDonations.view')}
                                </Link>
                              ) : (
                                <span className="btn btn-ghost hub-list-action-btn is-disabled">
                                  {t(`donationStatus.${d.status}`, { defaultValue: d.status })}
                                </span>
                              )}
                            </div>
                          </article>
                        );
                      })}
                    </div>
                    <div className="hub-list-foot">
                      <Link to="/my-donations" className="text-link">
                        {t('dashboard.seeAllActivity')} →
                      </Link>
                    </div>
                  </>
                )}
              </section>

              <section className="site-page-block hub-suggested-section">
                <div className="site-page-panel-header">
                  <h2>{t('dashboard.suggested')}</h2>
                  <p>{t('dashboard.suggestedLead')}</p>
                </div>
                {suggested.length === 0 ? (
                  <div className="site-page-empty">
                    <p>{t('dashboard.suggestedEmpty')}</p>
                    <div className="site-page-cta">
                      <Link to="/donate" className="btn btn-secondary">
                        {t('dashboard.exploreFundraisers')}
                      </Link>
                    </div>
                  </div>
                ) : (
                  <div className="fundraiser-grid">
                    {suggested.map((c) => (
                      <FundraiserCard key={c.id} fundraiser={c} variant="donate" />
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
