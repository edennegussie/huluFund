import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, formatDate } from '../api/client';
import FilterButtonGroup from '../components/FilterButtonGroup';
import Pagination from '../components/Pagination';
import StatusBadge from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { canDo } from '../lib/capabilities';
import RefTag from '../components/RefTag';

const PARTICIPATION_FILTERS = [
  { value: 'all', label: 'All members' },
  { value: 'organizing', label: 'Has fundraisers' },
  { value: 'donating', label: 'Has donations' },
];

export default function UsersPage() {
  const navigate = useNavigate();
  const { user: me } = useAuth();
  const [q, setQ] = useState('');
  const [participation, setParticipation] = useState('all');
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ users: [], pagination: { total: 0 } });
  const [error, setError] = useState('');
  const canView = canDo(me, 'users', 'view');

  const load = useCallback(async () => {
    setError('');
    try {
      const qs = new URLSearchParams({
        q,
        participation,
        active: 'true',
        page: String(page),
        limit: '20',
      });
      setData(await api(`/api/admin/users?${qs}`));
    } catch (err) {
      setError(err.message);
    }
  }, [q, participation, page]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1>Users</h1>
          <p className="muted page-sub">
            Active members only. Deactivated accounts are in the apps menu → Deactivated users.
          </p>
        </div>
      </header>

      {error ? <p className="form-error">{error}</p> : null}

      <div className="table-panel">
        <div className="toolbar">
          <input
            type="search"
            placeholder="Search name, email, phone"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
          />
          <div className="toolbar-filters">
            <FilterButtonGroup
              aria-label="Member participation"
              options={PARTICIPATION_FILTERS}
              value={participation}
              onChange={(next) => {
                setParticipation(next);
                setPage(1);
              }}
            />
          </div>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>User</th>
                <th>KYC</th>
                <th>Activity</th>
                <th>Joined</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {data.users.map((u) => (
                <tr
                  key={u.id}
                  className={canView ? 'is-clickable' : undefined}
                  onClick={canView ? () => navigate(`/users/${u.urlKey}`) : undefined}
                >
                  <td>
                    <div className="cell-stack">
                      <strong>
                        {u.firstName} {u.lastName}
                      </strong>
                      <span className="muted">{u.email || u.phone || '—'}</span>
                      <RefTag value={u.ref} />
                    </div>
                  </td>
                  <td>
                    <StatusBadge status={u.kycStatus || 'not_started'} />
                  </td>
                  <td>
                    {u.fundraiserCount ?? 0} fundraisers · {u.donationCount ?? 0} donations
                  </td>
                  <td>{formatDate(u.createdAt)}</td>
                  <td onClick={(e) => e.stopPropagation()}>
                    <div className="action-row">
                      {canView ? (
                        <button
                          type="button"
                          className="btn ghost sm"
                          onClick={() => navigate(`/users/${u.urlKey}`)}
                        >
                          View
                        </button>
                      ) : null}
                      {canDo(me, 'users', 'openIdentity') &&
                      ['pending', 'resubmit'].includes(u.kycStatus) ? (
                        <Link className="btn ghost sm" to="/verifications/identity">
                          Open KYC
                        </Link>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
              {!data.users.length ? (
                <tr>
                  <td colSpan={5} className="empty">
                    No users found.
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
