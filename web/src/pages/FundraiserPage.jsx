import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api, mediaUrl } from '../api/client';
import { money } from '../utils/money';
import { timeAgo } from '../utils/timeAgo';
import { useAuth } from '../context/AuthContext';
import ShareModal from '../components/ShareModal';
import ReportModal from '../components/ReportModal';
import DonationsModal from '../components/DonationsModal';
import FundraiserMediaGallery from '../components/FundraiserMediaGallery';
import FundraiserComments from '../components/FundraiserComments';
import { PUBLIC_STATUSES } from '../utils/fundraiserStatus';
import FetchSpinner from '../components/FetchSpinner';
import RefTag from '../components/RefTag';

function EditIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}

function FlagIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M5 21V4h8.5l-.35 2.2H19l-.9 5.1h-5.4l.3 1.9H5"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function FundraiserPage() {
  const { slug } = useParams();
  const { t } = useTranslation();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [shareOpen, setShareOpen] = useState(false);
  const [donationsOpen, setDonationsOpen] = useState(false);
  const [reportTarget, setReportTarget] = useState(null);

  useEffect(() => {
    let cancelled = false;
    setData(null);
    setError('');
    api(`/api/fundraisers/${slug}`)
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((e) => {
        if (!cancelled) setError(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, [slug]);

  if (error) {
    return (
      <section className="section">
        <div className="container error">{error}</div>
      </section>
    );
  }

  if (!data) {
    return (
      <div className="site-page">
        <section className="section">
          <div className="container">
            <FetchSpinner label={t('manage.loading')} className="fetch-spinner--block" />
          </div>
        </section>
      </div>
    );
  }

  const { fundraiser, updates, recentDonations, comments } = data;
  const isOrganizer =
    Boolean(user?.id) &&
    (user.id === fundraiser.organizerId || user.id === fundraiser.organizer?.id);
  const acceptingDonations = fundraiser.status === 'active' && !fundraiser.deletedAt;
  const acceptsEngagement =
    PUBLIC_STATUSES.includes(fundraiser.status) && !fundraiser.deletedAt;
  const statusNotice =
    fundraiser.status === 'completed'
      ? t('fundraiser.statusCompleted')
      : fundraiser.status === 'closed'
        ? t('fundraiser.statusClosed')
        : fundraiser.status === 'paused'
          ? t('fundraiser.statusPaused')
          : fundraiser.status === 'hidden'
            ? t('fundraiser.statusHidden')
            : !acceptingDonations
              ? t('fundraiser.notAccepting')
              : null;

  const organizer = fundraiser.organizer || {};
  const organizerName = [organizer.firstName, organizer.lastName].filter(Boolean).join(' ');
  const organizerInitial = (organizer.firstName?.[0] || organizerName?.[0] || 'H').toUpperCase();
  const organizerAvatar = mediaUrl(organizer.avatarUrl);
  const organizingYear = organizer.createdAt
    ? new Date(organizer.createdAt).getFullYear()
    : null;

  const categoryLabel =
    fundraiser.category?.slug === 'other' && fundraiser.category?.other
      ? fundraiser.category.other
      : fundraiser.category?.name;

  function messageOrganizer() {
    if (!organizer.id) return;
    if (user?.id && user.id === organizer.id) {
      navigate('/messages');
      return;
    }
    const next = `/messages?to=${encodeURIComponent(organizer.id)}&fundraiser=${encodeURIComponent(fundraiser.slug || '')}`;
    if (!user) {
      navigate(`/signin?next=${encodeURIComponent(next)}`);
      return;
    }
    navigate(next);
  }

  return (
    <section className="section fundraiser-page">
      <div className="container">
        <header className="fundraiser-header">
          <div className="fundraiser-header-copy">
            {fundraiser.category && (
              <p className="fundraiser-category meta">
                {fundraiser.category.slug === 'other' && fundraiser.category.other
                  ? `${fundraiser.category.name} — ${fundraiser.category.other}`
                  : fundraiser.category.name}
              </p>
            )}
            <h1 className="fundraiser-title">{fundraiser.title}</h1>
            <div className="fundraiser-ref">
              <RefTag value={fundraiser.ref} label={t('ref.fundraiser')} />
              {fundraiser.isVerified ? (
                <span className="fundraiser-verified-badge">{t('fundraiser.verifiedFundraiser')}</span>
              ) : null}
            </div>
          </div>
        </header>

        <div className="fundraiser-layout">
          <div className="fundraiser-main">
            <FundraiserMediaGallery
              media={fundraiser.media}
              coverImageUrl={fundraiser.coverImageUrl}
              alt={fundraiser.title}
            />

            <div className="fundraiser-mobile-donate">
              <div className="progress" aria-hidden>
                <span style={{ width: `${fundraiser.progressPercent}%` }} />
              </div>
              <p className="fundraiser-raised">
                <strong>{money(fundraiser.amountRaised, fundraiser.currency)}</strong>
                <span className="meta">
                  {' '}
                  {t('discover.of')} {money(fundraiser.goalAmount, fundraiser.currency)}{' '}
                  {t('fundraiser.goal')}
                </span>
              </p>
              {acceptingDonations ? (
                <Link to={`/donate/${fundraiser.slug}`} className="btn btn-secondary" style={{ width: '100%' }}>
                  {t('fundraiser.donate')}
                </Link>
              ) : (
                <p className="meta">{statusNotice}</p>
              )}
            </div>

            <div className="story">{fundraiser.story}</div>

            <div className="fundraiser-story-actions">
              {acceptingDonations ? (
                <Link to={`/donate/${fundraiser.slug}`} className="btn btn-secondary">
                  {t('fundraiser.donate')}
                </Link>
              ) : null}
              <button type="button" className="btn btn-ghost" onClick={() => setShareOpen(true)}>
                {t('fundraiser.share')}
              </button>
            </div>

            {fundraiser.documents?.length ? (
              <section aria-labelledby="documents-heading">
                <h2 id="documents-heading" className="fundraiser-section-title">
                  {t('fundraiser.documents')}
                </h2>
                <ul className="list-plain fundraiser-doc-list">
                  {fundraiser.documents.map((d) => (
                    <li key={d.id}>
                      <a href={mediaUrl(d.url)} target="_blank" rel="noreferrer">
                        {d.fileName || t('manage.document')}
                      </a>
                      <span className="meta">
                        {d.mimeType?.includes('pdf') ? 'PDF' : t('fundraiser.documentImage')}
                        {d.fileSize ? ` · ${Math.max(1, Math.round(d.fileSize / 1024))} KB` : ''}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            <h2 className="fundraiser-section-title">{t('fundraiser.updates')}</h2>
            <ul className="list-plain">
              {updates?.length ? (
                updates.map((u) => (
                  <li key={u.id}>
                    <strong>{u.title}</strong>
                    <div className="meta">{new Date(u.created_at).toLocaleDateString()}</div>
                    <p>{u.body}</p>
                  </li>
                ))
              ) : (
                <li className="meta">{t('fundraiser.noUpdates')}</li>
              )}
            </ul>

            <section className="organizers-section" aria-labelledby="organizers-heading">
              <h2 id="organizers-heading" className="fundraiser-section-title">
                {t('fundraiser.organizers')}
              </h2>
              <div className="organizer-row">
                <div className="organizer-avatar" aria-hidden>
                  {organizerAvatar ? (
                    <img src={organizerAvatar} alt="" />
                  ) : (
                    <span>{organizerInitial}</span>
                  )}
                </div>
                <div className="organizer-card-info">
                  {organizer.id ? (
                    <Link className="organizer-card-name" to={`/profile/${organizer.id}`}>
                      {organizerName || t('fundraiser.organizerRole')}
                    </Link>
                  ) : (
                    <p className="organizer-card-name">{organizerName || t('fundraiser.organizerRole')}</p>
                  )}
                  <p className="organizer-card-role">
                    {t('fundraiser.organizerRole')}
                    {organizer.isVerified ? (
                      <span className="organizer-verified"> · {t('fundraiser.verifiedOrganizer')}</span>
                    ) : null}
                  </p>
                  {organizingYear ? (
                    <p className="organizer-card-meta">
                      {t('fundraiser.organizingSince', { year: organizingYear })}
                    </p>
                  ) : null}
                </div>
                {organizer.id ? (
                  <div className="organizer-card-actions">
                    <button
                      type="button"
                      className="btn btn-outline organizer-message-btn"
                      onClick={messageOrganizer}
                    >
                      {t('fundraiser.messageOrganizer')}
                    </button>
                  </div>
                ) : null}
              </div>
            </section>

            <FundraiserComments
              fundraiserId={fundraiser.id}
              allowComments={fundraiser.allowComments !== false && acceptsEngagement}
              comments={comments}
              user={user}
              onCommentsChange={(updater) =>
                setData((prev) => ({
                  ...prev,
                  comments: typeof updater === 'function' ? updater(prev.comments) : updater,
                }))
              }
              onReport={(commentId) => setReportTarget({ type: 'comment', commentId })}
            />

            <footer className="fundraiser-page-footer">
              <div className="fundraiser-page-meta">
                <p className="fundraiser-page-meta-line">
                  {fundraiser.createdAt ? (
                    <span>
                      {t('fundraiser.createdAgo', { time: timeAgo(fundraiser.createdAt, t) })}
                    </span>
                  ) : null}
                  {fundraiser.createdAt && categoryLabel ? <span aria-hidden> · </span> : null}
                  {categoryLabel && fundraiser.category?.slug ? (
                    <Link
                      className="fundraiser-page-meta-category"
                      to={`/donate?category=${encodeURIComponent(fundraiser.category.slug)}`}
                    >
                      {categoryLabel}
                    </Link>
                  ) : categoryLabel ? (
                    <span>{categoryLabel}</span>
                  ) : null}
                </p>
                {fundraiser.locationCity || fundraiser.locationCommunity || fundraiser.locationCountry ? (
                  <p className="fundraiser-page-location">
                    {[fundraiser.locationCommunity, fundraiser.locationCity, fundraiser.locationCountry]
                      .filter(Boolean)
                      .join(', ')}
                  </p>
                ) : null}
              </div>

              {isOrganizer && !fundraiser.deletedAt ? (
                <Link to={`/fundraisers/${fundraiser.slug}/manage`} className="fundraiser-report-link">
                  <EditIcon />
                  <span>{t('manage.open')}</span>
                </Link>
              ) : null}

              {!isOrganizer ? (
                <button
                  type="button"
                  className="fundraiser-report-link"
                  onClick={() => setReportTarget({ type: 'fundraiser' })}
                >
                  <FlagIcon />
                  <span>{t('fundraiser.reportFundraiser')}</span>
                </button>
              ) : null}
            </footer>
          </div>

          <aside className="panel donate-rail">
            <div className="progress" aria-hidden>
              <span style={{ width: `${fundraiser.progressPercent}%` }} />
            </div>
            <p className="fundraiser-raised">
              <strong>{money(fundraiser.amountRaised, fundraiser.currency)}</strong>
              <br />
              <span className="meta">
                {t('discover.of')} {money(fundraiser.goalAmount, fundraiser.currency)}{' '}
                {t('fundraiser.goal')} · {fundraiser.donorCount} {t('discover.donors')}
              </span>
            </p>
            {acceptingDonations ? (
              <Link to={`/donate/${fundraiser.slug}`} className="btn btn-secondary" style={{ width: '100%' }}>
                {t('fundraiser.donate')}
              </Link>
            ) : (
              <p className="meta">{statusNotice}</p>
            )}
            <button
              type="button"
              className="btn btn-ghost"
              style={{ width: '100%', marginTop: '0.6rem' }}
              onClick={() => setShareOpen(true)}
            >
              {t('fundraiser.share')}
            </button>

            <h4 className="donate-rail-donations-title">{t('fundraiser.donations')}</h4>
            <ul className="list-plain donate-rail-donations">
              {recentDonations?.slice(0, 8).map((d) => (
                <li key={d.id}>
                  <div className="donate-rail-donation-row">
                    <strong className="donate-rail-donor-name">
                      {d.isAnonymous || !d.donorName ? t('donationsModal.anonymous') : d.donorName}
                    </strong>
                    <span className="donate-rail-donor-amount">{money(d.amount, d.currency)}</span>
                  </div>
                  {d.message ? <div className="meta">{d.message}</div> : null}
                </li>
              ))}
              {!recentDonations?.length && <li className="meta">{t('fundraiser.firstDonor')}</li>}
            </ul>
            {recentDonations?.length ? (
              <button
                type="button"
                className="donate-rail-see-all"
                onClick={() => setDonationsOpen(true)}
              >
                {t('fundraiser.seeAllDonations')}
              </button>
            ) : null}
          </aside>
        </div>
      </div>

      <ShareModal open={shareOpen} onClose={() => setShareOpen(false)} fundraiser={fundraiser} />
      <DonationsModal
        open={donationsOpen}
        onClose={() => setDonationsOpen(false)}
        fundraiser={fundraiser}
        initialDonations={recentDonations || []}
      />
      <ReportModal
        open={Boolean(reportTarget)}
        onClose={() => setReportTarget(null)}
        targetType={reportTarget?.type || 'fundraiser'}
        fundraiserId={fundraiser.id}
        commentId={reportTarget?.commentId}
        nextPath={`/fundraisers/${fundraiser.slug}`}
      />
    </section>
  );
}
