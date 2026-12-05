import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, formatDate, formatMoney } from '../api/client';
import FilterButtonGroup from '../components/FilterButtonGroup';
import FundraiserVerificationActions from '../components/FundraiserVerificationActions';
import Pagination from '../components/Pagination';
import StatusBadge from '../components/StatusBadge';
import RefTag from '../components/RefTag';

const VERIFIED_FILTERS = [
  { value: 'false', label: 'Not verified' },
  { value: 'true', label: 'Verified' },
  { value: 'all', label: 'All with documents' },
];

export default function FundraiserVerificationPage() {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [verified, setVerified] = useState('false');
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ fundraisers: [], pagination: { total: 0 } });
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    setError('');
    try {
      const qs = new URLSearchParams({
        q,
        status: 'all',
        verified,
        deleted: 'false',
        verificationQueue: 'true',
        page: String(page),
        limit: '20',
      });
      setData(await api(`/api/admin/fundraisers?${qs}`));
    } catch (err) {
      setError(err.message);
    }
  }, [q, verified, page]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1>Fundraiser Verification</h1>
          <p className="muted page-sub">
            Fundraisers with supporting documents. Open a fundraiser to verify it or message the
            organizer with requested changes — neither changes its status.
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
            aria-label="Fundraiser verification"
            options={VERIFIED_FILTERS}
            value={verified}
            onChange={(next) => {
              setVerified(next);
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
                  onClick={() => navigate(`/verifications/fundraisers/${c.id}`)}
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
                    <FundraiserVerificationActions
                      fundraiser={c}
                      onReview={() => navigate(`/verifications/fundraisers/${c.id}`)}
                    />
                  </td>
                </tr>
              ))}
              {!data.fundraisers.length ? (
                <tr>
                  <td colSpan={7} className="empty">
                    No fundraisers in this verification queue.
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
