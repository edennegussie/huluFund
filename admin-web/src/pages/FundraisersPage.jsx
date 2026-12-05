import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, formatDate, formatMoney } from '../api/client';
import FilterButtonGroup from '../components/FilterButtonGroup';
import FundraiserLifecycleActions from '../components/FundraiserLifecycleActions';
import Pagination from '../components/Pagination';
import StatusBadge from '../components/StatusBadge';
import RefTag from '../components/RefTag';

const STATUS_FILTERS = [
  { value: 'all', label: 'All statuses' },
  { value: 'draft', label: '1. Draft' },
  { value: 'active', label: '2. Active' },
  { value: 'paused', label: '3. Paused' },
  { value: 'hidden', label: '4. Hidden' },
  { value: 'completed', label: '5. Completed' },
  { value: 'closed', label: '6. Closed' },
  { value: 'under_review', label: '7. Under Review' },
  { value: 'removed', label: '8. Removed' },
];

export default function FundraisersPage() {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ fundraisers: [], pagination: { total: 0 } });
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    setError('');
    try {
      const qs = new URLSearchParams({
        q,
        status,
        deleted: 'false',
        page: String(page),
        limit: '20',
      });
      setData(await api(`/api/admin/fundraisers?${qs}`));
    } catch (err) {
      setError(err.message);
    }
  }, [q, status, page]);

  useEffect(() => {
    load();
  }, [load]);

  async function patch(id, body) {
    setBusyId(id);
    try {
      await api(`/api/admin/fundraisers/${id}`, { method: 'PATCH', body });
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
          <h1>Fundraisers</h1>
          <p className="muted page-sub">
            Active catalog — pause, close, or delete. Deleted items move to Recycle bin (apps menu).
          </p>
        </div>
      </header>

      {error ? <p className="form-error">{error}</p> : null}

      <div className="table-panel">
        <div className="toolbar">
          <input
            type="search"
            placeholder="Search title or slug"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
          />
          <FilterButtonGroup
            aria-label="Fundraiser status"
            options={STATUS_FILTERS}
            value={status}
            onChange={(next) => {
              setStatus(next);
              setPage(1);
            }}
          />
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Fundraiser</th>
                <th>Created by</th>
                <th>Raised</th>
                <th>Status</th>
                <th>Reports</th>
                <th>Updated</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {data.fundraisers.map((c) => (
                <tr
                  key={c.id}
                  className="is-clickable"
                  onClick={() => navigate(`/fundraisers/${c.id}`)}
                >
                  <td>
                    <div className="cell-stack">
                      <strong>{c.title}</strong>
                      <span className="mono muted">
                        <RefTag value={c.ref} /> {c.slug}
                      </span>
                    </div>
                  </td>
                  <td>
                    {c.organizer.firstName} {c.organizer.lastName}
                    <div className="muted">{c.organizer.email}</div>
                  </td>
                  <td>
                    {formatMoney(c.amountRaised, c.currency)}
                    <div className="muted">of {formatMoney(c.goalAmount, c.currency)}</div>
                  </td>
                  <td>
                    <StatusBadge status={c.status} />
                  </td>
                  <td>{c.reportCount}</td>
                  <td>{formatDate(c.updatedAt)}</td>
                  <td onClick={(e) => e.stopPropagation()}>
                    <FundraiserLifecycleActions
                      fundraiser={c}
                      busy={busyId === c.id}
                      onView={() => navigate(`/fundraisers/${c.id}`)}
                      onPatch={(body) => patch(c.id, body)}
                      showDelete={false}
                    />
                  </td>
                </tr>
              ))}
              {!data.fundraisers.length ? (
                <tr>
                  <td colSpan={7} className="empty">
                    No fundraisers found.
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
