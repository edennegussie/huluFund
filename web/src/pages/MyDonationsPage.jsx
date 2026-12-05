import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api, mediaUrl } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { money } from '../utils/money';
import { timeAgo } from '../utils/timeAgo';
import FetchSpinner from '../components/FetchSpinner';
import RefTag from '../components/RefTag';

const PLACEHOLDER =
  'https://images.pexels.com/photos/39539369/pexels-photo-39539369.jpeg?auto=compress&cs=tinysrgb&w=240&h=240';

function sumByCurrency(items) {
  const totals = {};
  for (const item of items) {
    const code = (item.currency || 'ETB').toUpperCase();
    totals[code] = (totals[code] || 0) + (Number(item.amount) || 0);
  }
  return Object.entries(totals)
    .map(([code, amount]) => money(amount, code))
    .join(' · ');
}

export default function MyDonationsPage() {
  const { t } = useTranslation();
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const [donations, setDonations] = useState([]);
  const [fetching, setFetching] = useState(true);

  useEffect(() => {
    if (!loading && !user) navigate('/signin');
  }, [user, loading, navigate]);

  useEffect(() => {
    if (!user) return;
    setFetching(true);
    api('/api/donations/mine', { auth: true })
      .then((d) => setDonations(d.donations || []))
      .catch(() => setDonations([]))
      .finally(() => setFetching(false));
  }, [user]);

  const countedDonations = useMemo(
    () => donations.filter((d) => d.status === 'succeeded'),
    [donations]
  );

  const impactByFundraiser = useMemo(() => {
    const map = new Map();
    for (const d of countedDonations) {
      const key = d.fundraiserId || d.fundraiserSlug || d.id;
      const existing = map.get(key);
      const amount = Number(d.amount) || 0;
      if (!existing) {
        map.set(key, {
          id: key,
          fundraiserTitle: d.fundraiserTitle,
          fundraiserSlug: d.fundraiserSlug,
          fundraiserCoverImageUrl: d.fundraiserCoverImageUrl,
          currency: d.currency || 'ETB',
          totalAmount: amount,
          giftCount: 1,
          refs: d.ref ? [d.ref] : [],
          latestAt: d.createdAt,
          status: d.status,
        });
        continue;
      }
      existing.totalAmount += amount;
      existing.giftCount += 1;
      if (d.ref) existing.refs.push(d.ref);
      if (new Date(d.createdAt) > new Date(existing.latestAt || 0)) {
        existing.latestAt = d.createdAt;
        existing.fundraiserCoverImageUrl =
          d.fundraiserCoverImageUrl || existing.fundraiserCoverImageUrl;
        existing.fundraiserTitle = d.fundraiserTitle || existing.fundraiserTitle;
      }
      if (d.status === 'succeeded') existing.status = 'succeeded';
    }
    return Array.from(map.values()).sort(
      (a, b) => new Date(b.latestAt || 0) - new Date(a.latestAt || 0)
    );
  }, [countedDonations]);

  const overallLabel = useMemo(() => sumByCurrency(countedDonations), [countedDonations]);

  if (loading || !user) {
    return (
      <div className="site-page account-page hub-list-page">
        <section className="section">
          <div className="container account-shell">
            <FetchSpinner label={t('myDonations.loading')} className="fetch-spinner--block" />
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
          <h1>{t('myDonations.title')}</h1>
          <Link to="/donate" className="btn hub-list-secondary-btn">
            {t('myDonations.explore')}
          </Link>
        </div>

        {fetching ? (
          <FetchSpinner label={t('myDonations.loading')} />
        ) : donations.length === 0 ? (
          <div className="hub-list-empty">
            <p>{t('myDonations.empty')}</p>
            <Link to="/donate" className="btn hub-list-secondary-btn">
              {t('myDonations.explore')}
            </Link>
          </div>
        ) : (
          <>
            {overallLabel && (
              <div className="impact-summary">
                <p className="impact-summary-label">{t('myDonations.totalImpact')}</p>
                <p className="impact-summary-amount">{overallLabel}</p>
              </div>
            )}

            <div className="hub-list-section">
              <h2>{t('myDonations.given')}</h2>
              <div className="hub-list">
                {impactByFundraiser.map((item) => {
                  const cover = mediaUrl(item.fundraiserCoverImageUrl) || PLACEHOLDER;
                  const amountLabel = money(item.totalAmount, item.currency);
                  return (
                    <article key={item.id} className="hub-list-card impact-card">
                      <div className="hub-list-thumb">
                        <img src={cover} alt="" />
                      </div>
                      <div className="hub-list-body">
                        {item.fundraiserSlug ? (
                          <Link to={`/fundraisers/${item.fundraiserSlug}`} className="hub-list-title-link">
                            <h3>{item.fundraiserTitle || t('myDonations.untitled')}</h3>
                            <p className="impact-you-gave">
                              {t('myDonations.youGave', { amount: amountLabel })}
                            </p>
                            <p className="impact-meta">
                              {item.giftCount > 1
                                ? t('myDonations.giftsMeta', {
                                    count: item.giftCount,
                                    time: timeAgo(item.latestAt, t),
                                  })
                                : t('myDonations.lastGift', {
                                    time: timeAgo(item.latestAt, t),
                                  })}
                            </p>
                          </Link>
                        ) : (
                          <>
                            <h3>{item.fundraiserTitle || t('myDonations.untitled')}</h3>
                            <p className="impact-you-gave">
                              {t('myDonations.youGave', { amount: amountLabel })}
                            </p>
                            <p className="impact-meta">
                              {item.giftCount > 1
                                ? t('myDonations.giftsMeta', {
                                    count: item.giftCount,
                                    time: timeAgo(item.latestAt, t),
                                  })
                                : t('myDonations.lastGift', {
                                    time: timeAgo(item.latestAt, t),
                                  })}
                            </p>
                          </>
                        )}
                        {item.refs.length ? (
                          <div className="ref-row">
                            {item.refs.map((ref) => (
                              <RefTag key={ref} value={ref} label={t('ref.donation')} />
                            ))}
                          </div>
                        ) : null}
                      </div>
                      <div className="impact-side">
                        <p className="impact-side-amount">{amountLabel}</p>
                        {item.fundraiserSlug ? (
                          <Link
                            to={`/fundraisers/${item.fundraiserSlug}`}
                            className="btn hub-list-action-btn"
                          >
                            {t('myDonations.view')}
                          </Link>
                        ) : (
                          <span className="btn hub-list-action-btn is-disabled">
                            {t(`donationStatus.${item.status}`, { defaultValue: item.status })}
                          </span>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          </>
        )}
      </div>
    </section>
    </div>
  );
}
