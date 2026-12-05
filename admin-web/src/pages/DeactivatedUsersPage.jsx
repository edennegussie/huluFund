import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, formatDate } from '../api/client';
import FilterButtonGroup from '../components/FilterButtonGroup';
import Pagination from '../components/Pagination';

const DEACTIVATED_BY_FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'self', label: 'Deactivated by self' },
  { value: 'admin', label: 'Deactivated by admin' },
];

function personName(person) {
  if (!person) return 'Self';
  const name = [person.firstName, person.lastName].filter(Boolean).join(' ').trim();
  return name || person.email || 'Self';
}

export default function DeactivatedUsersPage() {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [deactivatedBy, setDeactivatedBy] = useState('all');
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ items: [], pagination: { total: 0 } });
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const qs = new URLSearchParams({
        q,
        deactivatedBy,
        page: String(page),
        limit: '20',
      });
      setData(await api(`/api/admin/deactivated-users?${qs}`));
    } catch (err) {
      setError(err.message);
    }
  }, [q, deactivatedBy, page]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1>Deactivated users</h1>
          <p className="muted page-sub">
            Deactivated member accounts. Restore to return them to the main users list.
          </p>
        </div>
      </header>

      {error ? <p className="form-error">{error}</p> : null}

      <div className="table-panel">
        <div className="toolbar">
          <input
            type="search"
            placeholder="Search by name"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
          />
          <FilterButtonGroup
            aria-label="Deactivated by"
            options={DEACTIVATED_BY_FILTERS}
            value={deactivatedBy}
            onChange={(next) => {
              setDeactivatedBy(next);
              setPage(1);
            }}
          />
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Record name</th>
                <th>Record type</th>
                <th>Deactivated by</th>
                <th>Deactivated at</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((item) => (
                <tr
                  key={item.id}
                  className="is-clickable"
                  onClick={() => navigate(`/deactivated-users/${item.recordId}`)}
                >
                  <td>
                    <div className="cell-stack">
                      <strong>{item.recordName}</strong>
                      {item.recordSlug ? (
                        <span className="mono muted">{item.recordSlug}</span>
                      ) : null}
                    </div>
                  </td>
                  <td>User</td>
                  <td>{personName(item.deactivatedBy)}</td>
                  <td>{formatDate(item.deactivatedAt)}</td>
                  <td onClick={(e) => e.stopPropagation()}>
                    <div className="action-row">
                      <button
                        type="button"
                        className="btn ghost sm"
                        onClick={() => navigate(`/deactivated-users/${item.recordId}`)}
                      >
                        View
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {!data.items.length ? (
                <tr>
                  <td colSpan={5} className="empty">
                    No deactivated users.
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
