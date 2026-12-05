import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, formatDate, formatMoney, mediaUrl } from '../api/client';
import BackToListLink from '../components/BackToListLink';
import ReportStatusSelect from '../components/ReportStatusSelect';
import StatusBadge from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { canDo } from '../lib/capabilities';
import RefTag from '../components/RefTag';

export default function ReportedCommentDetailPage() {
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
      if (nextReport.targetType !== 'comment') {
        setError('This report is not a comment report.');
        setReport(nextReport);
        setFundraiserPayload(null);
        return;
      }
      let detail = null;
      if (nextReport.fundraiser?.id) {
        detail = await api(`/api/admin/fundraisers/${nextReport.fundraiser.id}`);
      }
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

  const fundraiser = fundraiserPayload?.fundraiser;
  const comments = useMemo(() => {
    const list = [...(fundraiserPayload?.comments || [])];
    const reportedId = report?.comment?.id;
    if (!reportedId) return list;
    if (!list.some((c) => c.id === reportedId) && report.comment) {
      list.unshift({
        id: report.comment.id,
        body: report.comment.body,
        isHidden: report.comment.isHidden,
        createdAt: report.comment.createdAt,
        author: report.comment.author,
      });
    }
    return list;
  }, [fundraiserPayload?.comments, report]);

  if (loading) {
    return (
      <div className="page">
        <p className="muted">Loading reported comment…</p>
      </div>
    );
  }

  if (!report) {
    return (
      <div className="page">
        <p className="form-error">{error || 'Report not found.'}</p>
        <Link to="/moderation/comments" className="btn ghost sm">
          Back to reported comments
        </Link>
      </div>
    );
  }

  const cover = mediaUrl(fundraiser?.coverImageUrl);
  const commenter = report.comment?.author;
  const canEditReport =
    canDo(user, 'reportedComments', 'markReviewing') ||
    canDo(user, 'reportedComments', 'dismiss') ||
    canDo(user, 'reportedComments', 'hideResolve');

  return (
    <div className="page fundraiser-readonly">
      <header className="page-header">
        <div>
          <h1>Reported comment</h1>
          <div className="ref-row">
            <RefTag label="Report ID" value={report.ref} />
            <RefTag label="Comment" value={report.comment?.ref} />
            <RefTag label="Fundraiser" value={fundraiser?.ref || report.fundraiser?.ref} />
          </div>
          <p className="muted page-sub">
            On {fundraiser?.title || report.fundraiser?.title || 'fundraiser'} · reported{' '}
            {formatDate(report.createdAt)}
          </p>
        </div>
        <BackToListLink to="/moderation/comments" />
      </header>

      {error ? <p className="form-error">{error}</p> : null}

      <div className="split-layout report-detail-layout">
        <div className="report-detail-main">
          {fundraiser ? (
            <section className="detail-panel fundraiser-main">
              <h2 className="fundraiser-context-title">Fundraiser context</h2>
              {cover ? (
                <img className="fundraiser-cover" src={cover} alt="" />
              ) : (
                <div className="fundraiser-cover fundraiser-cover-empty">No cover image</div>
              )}
              <h3 className="fundraiser-context-name">{fundraiser.title}</h3>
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
              </div>
              {fundraiser.summary ? <p className="fundraiser-summary">{fundraiser.summary}</p> : null}
              <div className="fundraiser-story clamp-story">{fundraiser.story}</div>
              <dl className="detail-list report-inline-details">
                <div>
                  <dt>Created by</dt>
                  <dd>
                    {fundraiser.organizer.firstName} {fundraiser.organizer.lastName}
                    <br />
                    <span className="muted">{fundraiser.organizer.email}</span>
                  </dd>
                </div>
                <div>
                  <dt>Status</dt>
                  <dd>
                    <StatusBadge status={fundraiser.status} />
                  </dd>
                </div>
                <div>
                  <dt>Slug</dt>
                  <dd className="mono">{fundraiser.slug}</dd>
                </div>
              </dl>
            </section>
          ) : (
            <p className="muted">Fundraiser context is unavailable for this report.</p>
          )}

          <section className="detail-panel">
            <h2>Comments on this fundraiser</h2>
            {comments.length ? (
              <ul className="readonly-list comment-moderation-list">
                {comments.map((c) => {
                  const highlighted = c.id === report.comment?.id;
                  return (
                    <li
                      key={c.id}
                      className={highlighted ? 'comment-row-highlighted' : undefined}
                    >
                      <strong>
                        {c.author
                          ? `${c.author.firstName} ${c.author.lastName}`
                          : 'Deleted user'}
                        {c.isHidden ? ' · hidden' : ''}
                        {highlighted ? ' · reported' : ''}
                      </strong>
                      <span>{c.body}</span>
                      <time className="muted">{formatDate(c.createdAt)}</time>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="muted">No comments loaded.</p>
            )}
          </section>
        </div>

        <aside className="report-side-stack">
          <section className="detail-panel reported-content-card">
            <header className="reported-content-head">
              <h2>Reported content details</h2>
            </header>

            <div className="report-fact-list">
              <div className="report-fact">
                <span className="report-fact-label">Status</span>
                <div className="report-fact-value report-fact-badges">
                  <StatusBadge status={report.status} />
                  {report.comment?.isHidden ? <StatusBadge status="hidden" /> : null}
                </div>
              </div>
              <div className="report-fact report-fact-emphasis">
                <span className="report-fact-label">Comment</span>
                <p className="report-fact-quote">{report.comment?.body || '—'}</p>
              </div>
              <div className="report-fact">
                <span className="report-fact-label">Commenter</span>
                <div className="report-fact-value">
                  <strong>
                    {commenter ? `${commenter.firstName} ${commenter.lastName}` : 'Deleted user'}
                  </strong>
                  {commenter?.email ? <span className="report-fact-sub">{commenter.email}</span> : null}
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
                <span className="report-fact-label">Commented</span>
                <div className="report-fact-value">{formatDate(report.comment?.createdAt)}</div>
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
              onChange={(body) => {
                if (body.status === 'resolved' && canDo(user, 'reportedComments', 'hideResolve')) {
                  patchReport({
                    ...body,
                    hideTarget: true,
                    resolutionNotes: body.resolutionNotes || 'Comment hidden after staff review',
                  });
                  return;
                }
                patchReport(body);
              }}
            />
            {report.comment?.isHidden && canDo(user, 'reportedComments', 'unhide') ? (
              <div className="stacked-actions">
                <button
                  type="button"
                  className="btn ghost"
                  disabled={busy}
                  onClick={() =>
                    patchReport({
                      hideTarget: false,
                      resolutionNotes: 'Comment unhidden',
                    })
                  }
                >
                  Unhide comment
                </button>
              </div>
            ) : null}
          </section>
        </aside>
      </div>
    </div>
  );
}
