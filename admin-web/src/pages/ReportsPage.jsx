import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, formatDate } from '../api/client';
import FilterButtonGroup from '../components/FilterButtonGroup';
import Pagination from '../components/Pagination';
import StatusBadge from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { canDo } from '../lib/capabilities';
import RefTag from '../components/RefTag';

const STATUS_FILTERS = [
  { value: 'pending', label: 'Pending' },
  { value: 'under_review', label: 'Under Review' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'dismissed', label: 'Dismissed' },
  { value: 'all', label: 'All' },
];

const TARGET_FILTERS = [
  { value: 'all', label: 'All types' },
  { value: 'fundraiser', label: 'Fundraisers' },
  { value: 'comment', label: 'Comments' },
];

export default function ReportsPage({
  lockedTarget = null,
  title = 'Reported content',
  subtitle = 'Reactive reports submitted by users.',
}) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [status, setStatus] = useState('all');
  const [targetType, setTargetType] = useState(lockedTarget || 'all');
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ reports: [], pagination: { total: 0 } });
  const [error, setError] = useState('');

  useEffect(() => {
    if (lockedTarget) setTargetType(lockedTarget);
  }, [lockedTarget]);

  const load = useCallback(async () => {
    setError('');
    try {
      const qs = new URLSearchParams({
        status,
        targetType: lockedTarget || targetType,
        page: String(page),
        limit: '20',
      });
      const res = await api(`/api/admin/reports?${qs}`);
      setData(res);
    } catch (err) {
      setError(err.message);
    }
  }, [status, targetType, lockedTarget, page]);

  useEffect(() => {
    load();
  }, [load]);

  const isCommentQueue = lockedTarget === 'comment';
  const isFundraiserQueue = lockedTarget === 'fundraiser';

  function openFundraiserReport(report) {
    navigate(`/moderation/fundraisers/${report.id}`);
  }

  function openCommentReport(report) {
    navigate(`/moderation/comments/${report.id}`);
  }

  const colSpan = isCommentQueue ? 8 : 6;

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1>{title}</h1>
          <p className="muted page-sub">{subtitle}</p>
        </div>
      </header>

      {error ? <p className="form-error">{error}</p> : null}

      <div className="table-panel">
        <div className="toolbar">
          <div className="toolbar-filters">
            <FilterButtonGroup
              aria-label="Report status"
              options={STATUS_FILTERS}
              value={status}
              onChange={(next) => {
                setStatus(next);
                setPage(1);
              }}
            />
            {!lockedTarget ? (
              <FilterButtonGroup
                aria-label="Report target type"
                options={TARGET_FILTERS}
                value={targetType}
                onChange={(next) => {
                  setTargetType(next);
                  setPage(1);
                }}
              />
            ) : null}
          </div>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                {isCommentQueue ? (
                  <>
                    <th>Comment</th>
                    <th>Hidden</th>
                    <th>Commenter</th>
                    <th>Fundraiser</th>
                    <th>Reason</th>
                    <th>Reporter</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </>
                ) : (
                  <>
                    <th>Target</th>
                    <th>Reason</th>
                    <th>Reporter</th>
                    <th>Status</th>
                    <th>When</th>
                    <th>Actions</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody>
              {data.reports.map((report) => {
                const isFundraiser = report.targetType === 'fundraiser';
                const isComment = report.targetType === 'comment';
                const commenter = report.comment?.author;

                if (isCommentQueue || (isComment && !isFundraiserQueue)) {
                  return (
                    <tr
                      key={report.id}
                      className="is-clickable"
                      onClick={() => openCommentReport(report)}
                    >
                      <td>
                        <div className="cell-stack">
                          <span className="clamp">{report.comment?.body || '—'}</span>
                          {report.details ? (
                            <span className="muted clamp">{report.details}</span>
                          ) : null}
                        </div>
                      </td>
                      <td>
                        {report.comment?.isHidden ? (
                          <StatusBadge status="hidden" />
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </td>
                      <td>
                        <div className="cell-stack">
                          <strong>
                            {commenter
                              ? `${commenter.firstName} ${commenter.lastName}`
                              : 'Deleted user'}
                          </strong>
                          {commenter?.email ? (
                            <span className="muted">{commenter.email}</span>
                          ) : null}
                        </div>
                      </td>
                      <td>
                        <div className="cell-stack">
                          <strong>{report.fundraiser?.title || '—'}</strong>
                          {report.fundraiser?.status ? (
                            <StatusBadge status={report.fundraiser.status} />
                          ) : null}
                          {report.fundraiser?.slug ? (
                            <span className="mono muted">{report.fundraiser.slug}</span>
                          ) : null}
                        </div>
                      </td>
                      <td>{report.reason}</td>
                      <td>
                        {report.reporter
                          ? `${report.reporter.firstName} ${report.reporter.lastName}`
                          : '—'}
                      </td>
                      <td>
                        <StatusBadge status={report.status} />
                        <div className="muted">{formatDate(report.createdAt)}</div>
                        <RefTag value={report.ref} />
                      </td>
                      <td onClick={(e) => e.stopPropagation()}>
                        <div className="action-row">
                          {canDo(user, 'reportedComments', 'view') ||
                          canDo(user, 'reportedComments', 'hideResolve') ? (
                            <button
                              type="button"
                              className="btn ghost sm"
                              onClick={() => openCommentReport(report)}
                            >
                              Review
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                }

                return (
                  <tr
                    key={report.id}
                    className={isFundraiser ? 'is-clickable' : undefined}
                    onClick={isFundraiser ? () => openFundraiserReport(report) : undefined}
                  >
                    <td>
                      <div className="cell-stack">
                        <strong>{report.fundraiser?.title || 'Fundraiser'}</strong>
                        {report.fundraiser?.status ? (
                          <StatusBadge status={report.fundraiser.status} />
                        ) : null}
                        {report.details ? <span className="muted">{report.details}</span> : null}
                      </div>
                    </td>
                    <td>{report.reason}</td>
                    <td>
                      {report.reporter
                        ? `${report.reporter.firstName} ${report.reporter.lastName}`
                        : '—'}
                    </td>
                    <td>
                      <StatusBadge status={report.status} />
                      <div>
                        <RefTag value={report.ref} />
                      </div>
                    </td>
                    <td>{formatDate(report.createdAt)}</td>
                    <td onClick={(e) => e.stopPropagation()}>
                      <div className="action-row">
                        {isFundraiser && canDo(user, 'reportedFundraisers', 'view') ? (
                          <button
                            type="button"
                            className="btn ghost sm"
                            onClick={() => openFundraiserReport(report)}
                          >
                            Open
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {!data.reports.length ? (
                <tr>
                  <td colSpan={colSpan} className="empty">
                    No reports in this filter.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </div>

      <Pagination page={page} limit={20} total={data.pagination.total} onChange={setPage} />
    </div>
  );
}

export function ReportedFundraisersPage() {
  return (
    <ReportsPage
      lockedTarget="fundraiser"
      title="Reported Fundraisers"
      subtitle="Open a report to review the fundraiser and change report or fundraiser status."
    />
  );
}

export function ReportedCommentsPage() {
  return (
    <ReportsPage
      lockedTarget="comment"
      title="Reported Comments"
      subtitle="Open a report to see the commenter, fundraiser context, and highlighted comment."
    />
  );
}
