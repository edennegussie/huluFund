import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, formatDate, formatMoney, mediaUrl, safeExternalUrl } from '../api/client';
import BackToListLink from '../components/BackToListLink';
import FundraiserLifecycleActions from '../components/FundraiserLifecycleActions';
import ReportStatusSelect from '../components/ReportStatusSelect';
import StatusBadge from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { canDo } from '../lib/capabilities';
import RefTag from '../components/RefTag';

export default function ReportedFundraiserDetailPage() {
  const { reportId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [report, setReport] = useState(null);
  const [fundraiserPayload, setFundraiserPayload] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async ({ silent = false } = {}) => {
    setError('');
    if (!silent) setLoading(true);
    try {
      const { report: nextReport } = await api(`/api/admin/reports/${reportId}`);
      if (nextReport.targetType !== 'fundraiser' || !nextReport.fundraiser?.id) {
        setError('This report is not linked to a fundraiser.');
        setReport(nextReport);
        setFundraiserPayload(null);
        return;
      }
      const detail = await api(`/api/admin/fundraisers/${nextReport.fundraiser.id}`);
      setReport(nextReport);
      setFundraiserPayload(detail);
    } catch (err) {
      setError(err.message);
      if (!silent) {
        setReport(null);
        setFundraiserPayload(null);
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [reportId]);

  useEffect(() => {
    load();
  }, [load]);

  async function patchReport(body) {
    setBusy(true);
    setError('');
    try {
      await api(`/api/admin/reports/${reportId}`, { method: 'PATCH', body });
      await load({ silent: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function patchFundraiser(body) {
    if (!fundraiserPayload?.fundraiser?.id) return;
    setBusy(true);
    setError('');
    try {
      await api(`/api/admin/fundraisers/${fundraiserPayload.fundraiser.id}`, {
        method: 'PATCH',
        body,
      });
      await load({ silent: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="page">
        <p className="muted">Loading reported fundraiser…</p>
      </div>
    );
  }

  if (!report) {
    return (
      <div className="page">
        <p className="form-error">{error || 'Report not found.'}</p>
        <Link to="/moderation/fundraisers" className="btn ghost sm">
          Back to reported fundraisers
        </Link>
      </div>
    );
  }

  const fundraiser = fundraiserPayload?.fundraiser;
  const updates = fundraiserPayload?.updates;
  const recentDonations = fundraiserPayload?.recentDonations;
  const comments = fundraiserPayload?.comments;
  const verificationDocs = fundraiserPayload?.verificationDocs;
  const cover = mediaUrl(fundraiser?.coverImageUrl);
  const location = fundraiser
    ? [fundraiser.locationCommunity, fundraiser.locationCity, fundraiser.locationCountry]
        .filter(Boolean)
        .join(', ')
    : '';
  const canEditReport =
    canDo(user, 'reportedFundraisers', 'markReviewing') ||
    canDo(user, 'reportedFundraisers', 'dismiss') ||
    canDo(user, 'reportedFundraisers', 'takeDownResolve');

  return (
    <div className="page fundraiser-readonly">
      <header className="page-header">
        <div>
          <h1>{fundraiser?.title || report.fundraiser?.title || 'Reported fundraiser'}</h1>
          <div className="ref-row">
            <RefTag label="Report ID" value={report.ref} />
            <RefTag label="Fundraiser" value={fundraiser?.ref || report.fundraiser?.ref} />
          </div>
          <p className="muted page-sub">
            Moderation review — report from{' '}
            {report.reporter
              ? `${report.reporter.firstName} ${report.reporter.lastName}`
              : 'unknown'}{' '}
            · {formatDate(report.createdAt)}
          </p>
        </div>
        <BackToListLink to="/moderation/fundraisers" />
      </header>

      {error ? <p className="form-error">{error}</p> : null}

      <div className="fundraiser-content-split">
        <div className="fundraiser-col">
          <section className="detail-panel fundraiser-main">
            {!fundraiser ? (
              <p className="muted">Fundraiser data is unavailable for this report.</p>
            ) : (
              <>
                {cover ? (
                  <img className="fundraiser-cover" src={cover} alt="" />
                ) : (
                  <div className="fundraiser-cover fundraiser-cover-empty">No cover image</div>
                )}

                <div className="fundraiser-progress">
                  <strong>
                    {formatMoney(fundraiser.amountRaised, fundraiser.currency)} raised of{' '}
                    {formatMoney(fundraiser.goalAmount, fundraiser.currency)}
                  </strong>
                  <div className="progress-track" aria-hidden>
                    <div
                      className="progress-fill"
                      style={{ width: `${fundraiser.progressPercent || 0}%` }}
                    />
                  </div>
                  <span className="muted">
                    {fundraiser.progressPercent || 0}% · {fundraiser.donorCount || 0} donations
                  </span>
                </div>

                {fundraiser.summary ? (
                  <p className="fundraiser-summary">{fundraiser.summary}</p>
                ) : null}
                <div className="fundraiser-story">{fundraiser.story}</div>

                {(fundraiser.media || []).length > 0 ? (
                  <div className="fundraiser-media">
                    <h3>Media</h3>
                    <div className="fundraiser-media-grid">
                      {fundraiser.media.map((item) =>
                        item.type === 'youtube' || /youtu/i.test(item.url || '') ? (
                          <a
                            key={item.id}
                            className="media-chip"
                            href={safeExternalUrl(item.url)}
                            target="_blank"
                            rel="noreferrer"
                          >
                            Video{item.caption ? `: ${item.caption}` : ''}
                          </a>
                        ) : (
                          <img key={item.id} src={mediaUrl(item.url)} alt={item.caption || ''} />
                        )
                      )}
                    </div>
                  </div>
                ) : null}
              </>
            )}
          </section>

          {fundraiser ? (
            <>
              <section className="detail-panel">
                <h2>Updates</h2>
                {updates?.length ? (
                  <ul className="readonly-list">
                    {updates.map((u) => (
                      <li key={u.id}>
                        <strong>{u.title}</strong>
                        <span className="clamp">{u.body}</span>
                        <time className="muted">{formatDate(u.createdAt)}</time>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="muted">No updates posted.</p>
                )}
              </section>

              <div className="fundraiser-lower-split">
                <div className="fundraiser-col">
                  <section className="detail-panel">
                    <h2>Details</h2>
                    <dl className="detail-list">
                      <div>
                        <dt>Created by</dt>
                        <dd>
                          {fundraiser.organizer.firstName} {fundraiser.organizer.lastName}
                          <br />
                          <span className="muted">{fundraiser.organizer.email}</span>
                        </dd>
                      </div>
                      <div>
                        <dt>Category</dt>
                        <dd>
                          {fundraiser.categoryName || fundraiser.categorySlug || '—'}
                          {fundraiser.categoryOther ? ` · ${fundraiser.categoryOther}` : ''}
                        </dd>
                      </div>
                      <div>
                        <dt>Beneficiary</dt>
                        <dd>
                          {fundraiser.beneficiaryName || '—'}
                          {fundraiser.beneficiaryType ? (
                            <span className="muted">
                              {' '}
                              ({String(fundraiser.beneficiaryType).replace(/_/g, ' ')})
                            </span>
                          ) : null}
                        </dd>
                      </div>
                      <div>
                        <dt>Location</dt>
                        <dd>{location || '—'}</dd>
                      </div>
                      <div>
                        <dt>Published</dt>
                        <dd>{formatDate(fundraiser.publishedAt)}</dd>
                      </div>
                      <div>
                        <dt>Updated</dt>
                        <dd>{formatDate(fundraiser.updatedAt)}</dd>
                      </div>
                      <div>
                        <dt>Open reports</dt>
                        <dd>{fundraiser.reportCount}</dd>
                      </div>
                      <div>
                        <dt>Verified</dt>
                        <dd>{fundraiser.isVerified ? 'Yes' : 'No'}</dd>
                      </div>
                    </dl>
                  </section>

                  <section className="detail-panel">
                    <h2>Documents</h2>
                    {verificationDocs?.length ? (
                      <div className="doc-grid">
                        {verificationDocs.map((d) => (
                          <a
                            key={d.id}
                            href={mediaUrl(d.fileUrl)}
                            target="_blank"
                            rel="noreferrer"
                          >
                            {d.fileName || 'Document'}
{d.isPublic ? ' · Public' : ' · Private'}
                          </a>
                        ))}
                      </div>
                    ) : (
                      <p className="muted">No documents.</p>
                    )}
                  </section>

                  <section className="detail-panel">
                    <h2>Comments</h2>
                    {comments?.length ? (
                      <ul className="readonly-list">
                        {comments.map((c) => (
                          <li key={c.id}>
                            <strong>
                              {c.author
                                ? `${c.author.firstName} ${c.author.lastName}`
                                : 'Deleted user'}
                              {c.isHidden ? ' · hidden' : ''}
                            </strong>
                            <span className="clamp">{c.body}</span>
                            <time className="muted">{formatDate(c.createdAt)}</time>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="muted">No comments.</p>
                    )}
                  </section>
                </div>

                <div className="fundraiser-col">
                  <section className="detail-panel">
                    <h2>Recent donations</h2>
                    {recentDonations?.length ? (
                      <ul className="readonly-list">
                        {recentDonations.map((d) => (
                          <li key={d.id}>
                            <strong>{formatMoney(d.amount, d.currency)}</strong>
                            <span>
                              {d.donorName || 'Anonymous'}
                              {d.message ? ` — ${d.message}` : ''}
                            </span>
                            <time className="muted">{formatDate(d.createdAt)}</time>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="muted">No donations yet.</p>
                    )}
                  </section>
                </div>
              </div>
            </>
          ) : null}
        </div>

        <div className="fundraiser-col report-side-stack">
          <section className="detail-panel">
            <h2>Status overview</h2>
            <div className="status-overview">
              {fundraiser ? (
                <span className="banner-chip">
                  <span className="banner-chip-label">Fundraiser</span>
                  <StatusBadge status={fundraiser.status} />
                </span>
              ) : null}
              {fundraiser ? (
                <span className="banner-chip">
                  <span className="banner-chip-label">Verification</span>
                  <StatusBadge status={fundraiser.isVerified ? 'verified' : 'not_verified'} />
                </span>
              ) : null}
              {fundraiser?.deletedAt ? <StatusBadge status="deleted" /> : null}
              <span className="banner-chip">
                <span className="banner-chip-label">Reported content details</span>
                <StatusBadge status={report.status} />
              </span>
            </div>
            {fundraiser ? <p className="muted mono status-overview-slug">{fundraiser.slug}</p> : null}
          </section>

          <section className="detail-panel reported-content-card">
            <header className="reported-content-head">
              <h2>Reported content details</h2>
            </header>

            <div className="report-fact-list">
              <div className="report-fact">
                <span className="report-fact-label">Status</span>
                <div className="report-fact-value report-fact-badges">
                  <StatusBadge status={report.status} />
                </div>
              </div>
              <div className="report-fact">
                <span className="report-fact-label">Reason</span>
                <div className="report-fact-value">{report.reason || '—'}</div>
              </div>
              <div className="report-fact">
                <span className="report-fact-label">Details</span>
                <div className="report-fact-value">{report.details || '—'}</div>
              </div>
              <div className="report-fact">
                <span className="report-fact-label">Reporter</span>
                <div className="report-fact-value">
                  <strong>
                    {report.reporter
                      ? `${report.reporter.firstName} ${report.reporter.lastName}`
                      : '—'}
                  </strong>
                  {report.reporter?.email ? (
                    <span className="report-fact-sub">{report.reporter.email}</span>
                  ) : null}
                </div>
              </div>
              <div className="report-fact">
                <span className="report-fact-label">Reported</span>
                <div className="report-fact-value">{formatDate(report.createdAt)}</div>
              </div>
              <div className="report-fact">
                <span className="report-fact-label">Resolution notes</span>
                <div className="report-fact-value report-fact-notes">
                  {report.resolutionNotes || '—'}
                </div>
              </div>
            </div>
          </section>

          <section className="detail-panel report-actions-card">
            <header className="reported-content-head">
              <h2>Actions</h2>
            </header>
            <ReportStatusSelect
              value={report.status}
              busy={busy}
              canChange={canEditReport}
              allowTakeDownResolve={canDo(user, 'reportedFundraisers', 'takeDownResolve')}
              onChange={patchReport}
            />
            {fundraiser ? (
              <FundraiserLifecycleActions
                fundraiser={fundraiser}
                busy={busy}
                onPatch={patchFundraiser}
                showStatusControl
              />
            ) : null}
          </section>
        </div>
      </div>
    </div>
  );
}
