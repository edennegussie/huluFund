import { useCallback, useEffect, useState } from 'react';
import { api, formatDate } from '../api/client';
import FilterButtonGroup from '../components/FilterButtonGroup';
import Pagination from '../components/Pagination';
import StatusBadge from '../components/StatusBadge';
import RefTag from '../components/RefTag';

const HIDDEN_FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'false', label: 'Visible' },
  { value: 'true', label: 'Hidden' },
];

export default function CommentsPage() {
  const [q, setQ] = useState('');
  const [hidden, setHidden] = useState('all');
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ comments: [], pagination: { total: 0 } });
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    setError('');
    try {
      const qs = new URLSearchParams({ q, hidden, page: String(page), limit: '20' });
      setData(await api(`/api/admin/comments?${qs}`));
    } catch (err) {
      setError(err.message);
    }
  }, [q, hidden, page]);

  useEffect(() => {
    load();
  }, [load]);

  async function toggleHidden(comment) {
    setBusyId(comment.id);
    try {
      await api(`/api/admin/comments/${comment.id}`, {
        method: 'PATCH',
        body: { isHidden: !comment.isHidden },
      });
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <p className="eyebrow">Moderation</p>
          <h1>Comments</h1>
        </div>
      </header>

      {error ? <p className="form-error">{error}</p> : null}

      <div className="table-panel">
        <div className="toolbar">
          <input
            type="search"
            placeholder="Search comment text"
            value={q}
            onChange={(e) => { setQ(e.target.value); setPage(1); }}
          />
          <FilterButtonGroup
            aria-label="Comment visibility"
            options={HIDDEN_FILTERS}
            value={hidden}
            onChange={(next) => {
              setHidden(next);
              setPage(1);
            }}
          />
        </div>
        <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Comment</th>
              <th>Fundraiser</th>
              <th>Author</th>
              <th>Reports</th>
              <th>When</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {data.comments.map((c) => (
              <tr key={c.id}>
                <td>
                  <div className="cell-stack">
                    <span className="clamp">{c.body}</span>
                    <RefTag value={c.ref} />
                    {c.isHidden ? <StatusBadge status="hidden" /> : null}
                  </div>
                </td>
                <td>{c.fundraiser?.title}</td>
                <td>
                  {c.author
                    ? `${c.author.firstName} ${c.author.lastName}`
                    : 'Deleted user'}
                </td>
                <td>{c.openReports}</td>
                <td>{formatDate(c.createdAt)}</td>
                <td>
                  <button
                    type="button"
                    className={`btn sm ${c.isHidden ? 'ghost' : 'danger'}`}
                    disabled={busyId === c.id}
                    onClick={() => toggleHidden(c)}
                  >
                    {c.isHidden ? 'Unhide' : 'Hide'}
                  </button>
                </td>
              </tr>
            ))}
            {!data.comments.length ? (
              <tr>
                <td colSpan={6} className="empty">
                  No comments found.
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
