import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, formatDate } from '../api/client';
import FilterButtonGroup from '../components/FilterButtonGroup';
import Pagination from '../components/Pagination';
import { useAuth } from '../context/AuthContext';
import { canDo } from '../lib/capabilities';

const TYPE_FILTERS = [
  { value: 'all', label: 'All types' },
  { value: 'fundraiser', label: 'Fundraisers' },
];

const TYPE_LABELS = {
  fundraiser: 'Fundraiser',
};

function personName(person) {
  if (!person) return '—';
  const name = [person.firstName, person.lastName].filter(Boolean).join(' ').trim();
  return name || person.email || '—';
}

export default function RecycleBinPage() {
  const { user } = useAuth();
  const [q, setQ] = useState('');
  const [recordType, setRecordType] = useState('all');
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ items: [], pagination: { total: 0 } });
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);
  const canRestore = canDo(user, 'fundraisers', 'deleteRestore');

  const load = useCallback(async () => {
    setError('');
    try {
      const qs = new URLSearchParams({
        q,
        recordType,
        page: String(page),
        limit: '20',
      });
      setData(await api(`/api/admin/recycle-bin?${qs}`));
    } catch (err) {
      setError(err.message);
    }
  }, [q, recordType, page]);

  useEffect(() => {
    load();
  }, [load]);

  async function restore(item) {
    setBusyId(item.id);
    setError('');
    try {
      await api(`/api/admin/recycle-bin/${item.recordType}/${item.recordId}/restore`, {
        method: 'POST',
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
          <h1>Recycle bin</h1>
          <p className="muted page-sub">
            Soft-deleted records. Restore to return them to the main ops lists.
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
            aria-label="Record type"
            options={TYPE_FILTERS}
            value={recordType}
            onChange={(next) => {
              setRecordType(next);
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
                <th>Deleted by</th>
                <th>Deleted at</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((item) => (
                <tr key={`${item.recordType}-${item.id}`}>
                  <td>
                    <div className="cell-stack">
                      {item.recordType === 'fundraiser' ? (
                        <Link to={`/fundraisers/${item.recordId}`} className="user-related-link">
                          <strong>{item.recordName}</strong>
                        </Link>
                      ) : (
                        <strong>{item.recordName}</strong>
                      )}
                      {item.recordSlug ? (
                        <span className="mono muted">{item.recordSlug}</span>
                      ) : null}
                    </div>
                  </td>
                  <td>{TYPE_LABELS[item.recordType] || item.recordType}</td>
                  <td>{personName(item.deletedBy)}</td>
                  <td>{formatDate(item.deletedAt)}</td>
                  <td>
                    {canRestore ? (
                      <button
                        type="button"
                        className="btn ghost sm"
                        disabled={busyId === item.id}
                        onClick={() => restore(item)}
                      >
                        Restore
                      </button>
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </td>
                </tr>
              ))}
              {!data.items.length ? (
                <tr>
                  <td colSpan={5} className="empty">
                    Recycle bin is empty.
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
