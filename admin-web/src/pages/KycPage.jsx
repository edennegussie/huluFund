import { useCallback, useEffect, useState } from 'react';
import { api, formatDate, mediaUrl } from '../api/client';
import FilterButtonGroup from '../components/FilterButtonGroup';
import Pagination from '../components/Pagination';
import StatusBadge from '../components/StatusBadge';
import RefTag from '../components/RefTag';

const STATUS_FILTERS = [
  { value: 'pending', label: 'Pending' },
  { value: 'resubmit', label: 'Resubmit' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'all', label: 'All submitted' },
];

export default function KycPage() {
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ items: [], pagination: { total: 0 } });
  const [selected, setSelected] = useState(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError('');
    try {
      const qs = new URLSearchParams({ status, page: String(page), limit: '20' });
      const res = await api(`/api/admin/kyc?${qs}`);
      setData(res);
    } catch (err) {
      setError(err.message);
    }
  }, [status, page]);

  useEffect(() => {
    load();
  }, [load]);

  async function review(nextStatus) {
    if (!selected) return;
    setBusy(true);
    setError('');
    try {
      await api(`/api/admin/kyc/${selected.userId}/review`, {
        method: 'POST',
        body: {
          status: nextStatus,
          rejectionReason: nextStatus === 'approved' ? null : reason || null,
        },
      });
      setSelected(null);
      setReason('');
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1>Identity Verification</h1>
          <p className="muted page-sub">
            Only members who submitted Get verified. Approve, ask for resubmit, or reject.
          </p>
        </div>
      </header>

      {error ? <p className="form-error">{error}</p> : null}

      <div className="split-layout">
        <div className="table-panel">
          <div className="toolbar">
            <FilterButtonGroup
              aria-label="Identity verification status"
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
                <th>User</th>
                <th>Legal name</th>
                <th>Status</th>
                <th>Submitted</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((item) => (
                <tr
                  key={item.id}
                  className={selected?.id === item.id ? 'is-selected' : ''}
                  onClick={() => {
                    setSelected(item);
                    setReason(item.rejectionReason || '');
                  }}
                >
                  <td>
                    <strong>
                      {item.user.firstName} {item.user.lastName}
                    </strong>
                    <div className="muted">{item.user.email}</div>
                    <RefTag value={item.ref} />
                  </td>
                  <td>
                    {item.legalFirstName} {item.legalLastName}
                  </td>
                  <td>
                    <StatusBadge status={item.status} />
                  </td>
                  <td>{formatDate(item.submittedAt)}</td>
                </tr>
              ))}
              {!data.items.length ? (
                <tr>
                  <td colSpan={4} className="empty">
                    No KYC records in this filter.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
          </div>
          <Pagination page={page} limit={20} total={data.pagination.total} onChange={setPage} />
        </div>

        <aside className="detail-panel">
          {selected ? (
            <>
              <h2>Review</h2>
              <dl className="detail-list">
                <div>
                  <dt>Account</dt>
                  <dd>
                    {selected.user.firstName} {selected.user.lastName}
                    <br />
                    {selected.user.email}
                  </dd>
                </div>
                <div>
                  <dt>Legal name</dt>
                  <dd>
                    {selected.legalFirstName} {selected.legalLastName}
                  </dd>
                </div>
                <div>
                  <dt>DOB / nationality</dt>
                  <dd>
                    {selected.dateOfBirth || '—'} · {selected.nationality || '—'}
                  </dd>
                </div>
                <div>
                  <dt>Address</dt>
                  <dd>
                    {[selected.addressLine1, selected.city, selected.region, selected.countryCode]
                      .filter(Boolean)
                      .join(', ') || '—'}
                  </dd>
                </div>
                <div>
                  <dt>ID number</dt>
                  <dd>{selected.idDocumentNumber || '—'}</dd>
                </div>
                <div>
                  <dt>Verified</dt>
                  <dd>{selected.user?.isVerified ? 'Yes' : 'No'}</dd>
                </div>
              </dl>

              <div className="doc-grid">
                {selected.idDocumentFrontUrl ? (
                  <a href={mediaUrl(selected.idDocumentFrontUrl)} target="_blank" rel="noreferrer">
                    Government ID
                  </a>
                ) : (
                  <span className="muted">No government ID uploaded</span>
                )}
                {selected.idDocumentBackUrl ? (
                  <a href={mediaUrl(selected.idDocumentBackUrl)} target="_blank" rel="noreferrer">
                    Back ID
                  </a>
                ) : null}
                {selected.selfieUrl ? (
                  <a href={mediaUrl(selected.selfieUrl)} target="_blank" rel="noreferrer">
                    Selfie
                  </a>
                ) : null}
              </div>

              <label>
                Rejection / resubmit note
                <textarea
                  rows={3}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Required when rejecting or asking to resubmit — shown to the member"
                />
              </label>

              <div className="action-row">
                <button
                  type="button"
                  className="btn primary"
                  disabled={busy}
                  onClick={() => review('approved')}
                >
                  Mark verified
                </button>
                <button
                  type="button"
                  className="btn ghost"
                  disabled={busy || !reason.trim()}
                  onClick={() => review('resubmit')}
                >
                  Ask resubmit
                </button>
                <button
                  type="button"
                  className="btn danger"
                  disabled={busy || !reason.trim()}
                  onClick={() => review('rejected')}
                >
                  Reject
                </button>
              </div>
            </>
          ) : (
            <p className="muted">Select a verification to review.</p>
          )}
        </aside>
      </div>
    </div>
  );
}
