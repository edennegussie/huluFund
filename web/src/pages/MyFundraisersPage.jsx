import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api, mediaUrl } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { money } from '../utils/money';
import { timeAgo } from '../utils/timeAgo';
import FetchSpinner from '../components/FetchSpinner';
import RefTag from '../components/RefTag';

const PLACEHOLDER =
  'https://images.pexels.com/photos/35305047/pexels-photo-35305047.jpeg?auto=compress&cs=tinysrgb&w=240&h=240';

export default function MyFundraisersPage() {
  const { t } = useTranslation();
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const [fundraisers, setFundraisers] = useState([]);
  const [fetching, setFetching] = useState(true);

  useEffect(() => {
    if (!loading && !user) navigate('/signin');
  }, [user, loading, navigate]);

  const load = useCallback(() => {
    if (!user) return;
    setFetching(true);
    api('/api/fundraisers/mine', { auth: true })
      .then((d) => setFundraisers(d.fundraisers || []))
      .catch(() => setFundraisers([]))
      .finally(() => setFetching(false));
  }, [user]);

  useEffect(() => {
    load();
  }, [load]);

  const sections = useMemo(() => {
    const live = fundraisers.filter((c) => !c.deletedAt);
    const drafts = live.filter((c) => c.status === 'draft');
    const active = live.filter((c) => c.status === 'active');
    const paused = live.filter((c) => c.status === 'paused');
    const hidden = live.filter((c) => c.status === 'hidden');
    const closed = live.filter((c) => c.status === 'closed');
    const underReview = live.filter((c) => c.status === 'under_review');
    const completed = live.filter((c) => c.status === 'completed');
    const removed = live.filter((c) => c.status === 'removed');
    return [
      { key: 'drafts', title: t('myFundraisers.drafts'), items: drafts },
      { key: 'active', title: t('myFundraisers.active'), items: active },
      { key: 'paused', title: t('myFundraisers.paused'), items: paused },
      { key: 'hidden', title: t('myFundraisers.hidden'), items: hidden },
      { key: 'completed', title: t('myFundraisers.completed'), items: completed },
      { key: 'closed', title: t('myFundraisers.closed'), items: closed },
      { key: 'underReview', title: t('myFundraisers.underReview'), items: underReview },
      { key: 'removed', title: t('myFundraisers.removed'), items: removed },
    ].filter((s) => s.items.length > 0);
  }, [fundraisers, t]);

  if (loading || !user) {
    return (
      <div className="site-page account-page hub-list-page">
        <section className="section">
          <div className="container account-shell">
            <FetchSpinner label={t('myFundraisers.loading')} className="fetch-spinner--block" />
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="site-page account-page hub-list-page">
      <section className="section">
        <div className="container account-shell">
          <div className="hub-list-header">
            <h1>{t('myFundraisers.title')}</h1>
            <Link to="/start" className="btn hub-list-primary-btn">
              {t('nav.start')}
            </Link>
          </div>

          {fetching ? (
            <FetchSpinner label={t('myFundraisers.loading')} />
          ) : fundraisers.length === 0 ? (
            <div className="hub-list-empty">
              <p>{t('myFundraisers.empty')}</p>
              <Link to="/start" className="btn hub-list-primary-btn">
                {t('nav.start')}
              </Link>
            </div>
          ) : (
            sections.map((section) => (
              <div key={section.key} className="hub-list-section">
                <h2>{section.title}</h2>
                <div className="hub-list">
                  {section.items.map((c) => {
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
                          {c.slug ? (
                            <Link to={`/fundraisers/${c.slug}`} className="hub-list-title-link">
                              <h3>{c.title || t('myFundraisers.untitled')}</h3>
                              <p>{meta}</p>
                            </Link>
                          ) : (
                            <>
                              <h3>{c.title || t('myFundraisers.untitled')}</h3>
                              <p>{meta}</p>
                            </>
                          )}
                          <RefTag value={c.ref} label={t('ref.fundraiser')} />
                        </div>
                        <div className="hub-list-actions">
                          {!['under_review', 'removed'].includes(c.status) ? (
                            <Link
                              to={`/fundraisers/${c.slug}/manage`}
                              className="btn hub-list-action-btn"
                            >
                              {isDraft ? t('myFundraisers.finishDraft') : t('manage.open')}
                            </Link>
                          ) : null}
                          {!isDraft ? (
                            <Link
                              to={`/fundraisers/${c.slug}`}
                              className="btn btn-ghost hub-list-action-btn"
                            >
                              {t('myFundraisers.view')}
                            </Link>
                          ) : null}
                        </div>
                      </article>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
