import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api, formatDate, formatMoney, mediaUrl } from '../api/client';
import BackToListLink from '../components/BackToListLink';
import ConfirmModal from '../components/ConfirmModal';
import StatusBadge from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { canDo } from '../lib/capabilities';
import RefTag from '../components/RefTag';

function personName(person) {
  if (!person) return 'Self';
  const name = [person.firstName, person.lastName].filter(Boolean).join(' ').trim();
  return name || person.email || 'Self';
}

export default function DeactivatedUserDetailPage() {
  const { id: urlKey } = useParams();
  const navigate = useNavigate();
  const { user: me } = useAuth();
  const [payload, setPayload] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [confirmRestore, setConfirmRestore] = useState(false);
  const canRestore = canDo(me, 'users', 'deactivate');

  const load = useCallback(async () => {
    setError('');
    setLoading(true);
    try {
      const next = await api(`/api/admin/users/${urlKey}`);
      if (next?.user?.isActive) {
        navigate(`/users/${urlKey}`, { replace: true });
        return;
      }
      setPayload(next);
    } catch (err) {
      setError(err.message);
      setPayload(null);
    } finally {
      setLoading(false);
    }
  }, [urlKey, navigate]);

  useEffect(() => {
    load();
  }, [load]);

  async function restore() {
    setBusy(true);
    setError('');
    try {
      await api(`/api/admin/deactivated-users/${urlKey}/restore`, { method: 'POST' });
      setConfirmRestore(false);
      navigate('/deactivated-users');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="page">
        <p className="muted">Loading deactivated user…</p>
      </div>
    );
  }

  if (!payload?.user) {
    return (
      <div className="page">
        <p className="form-error">{error || 'Deactivated user not found.'}</p>
        <BackToListLink to="/deactivated-users" />
      </div>
    );
  }

  const { user, kyc, fundraisers, donations } = payload;
  const avatar = mediaUrl(user.avatarUrl);
  const displayName = `${user.firstName} ${user.lastName}`.trim() || 'User';

  return (
    <div className="page fundraiser-readonly">
      <header className="page-header">
        <div>
          <h1>{displayName}</h1>
          <div className="ref-row">
            <RefTag label="User ID" value={user.ref} />
            <RefTag label="KYC" value={kyc?.ref} />
          </div>
          <p className="muted page-sub">
            Deactivated account — review details and restore to return them to the users list.
          </p>
        </div>
        <BackToListLink to="/deactivated-users" />
      </header>

      {error ? <p className="form-error">{error}</p> : null}

      <div className="fundraiser-content-split">
        <div className="fundraiser-col">
          <section className="detail-panel fundraiser-main">
            <div className="user-profile-hero">
              {avatar ? (
                <img className="user-avatar" src={avatar} alt="" />
              ) : (
                <div className="user-avatar user-avatar-empty" aria-hidden>
                  {displayName.slice(0, 1).toUpperCase()}
                </div>
              )}
              <div className="user-profile-copy">
                <strong>{displayName}</strong>
                <span className="muted">{user.email || 'No email'}</span>
                {user.phone ? <span className="muted">{user.phone}</span> : null}
              </div>
            </div>
            {user.bio ? <p className="fundraiser-summary">{user.bio}</p> : null}
          </section>

          <section className="detail-panel">
            <h2>Fundraisers</h2>
            {fundraisers?.length ? (
              <ul className="readonly-list">
                {fundraisers.map((c) => (
                  <li key={c.id}>
                    <strong>{c.title}</strong>
                    <span className="action-row">
                      <StatusBadge status={c.status} />
                      {c.isVerified ? <StatusBadge status="verified" /> : null}
                      {c.deletedAt ? <StatusBadge status="deleted" /> : null}
                    </span>
                    <span className="muted">
                      {formatMoney(c.amountRaised, c.currency)} of{' '}
                      {formatMoney(c.goalAmount, c.currency)} · {formatDate(c.updatedAt)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">No fundraisers created.</p>
            )}
          </section>

          <section className="detail-panel">
            <h2>Donations</h2>
            {donations?.length ? (
              <ul className="readonly-list">
                {donations.map((d) => (
                  <li key={d.id}>
                    <strong>{formatMoney(d.amount, d.currency)}</strong>
                    <span>
                      {d.fundraiser?.title || 'Unknown fundraiser'}
                      {d.isAnonymous ? ' · anonymous' : ''}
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

        <div className="fundraiser-col report-side-stack">
          <section className="detail-panel reported-content-card">
            <header className="reported-content-head">
              <h2>Deactivation details</h2>
            </header>

            <div className="report-fact-list">
              <div className="report-fact">
                <span className="report-fact-label">Status</span>
                <div className="report-fact-value report-fact-badges">
                  <StatusBadge status="rejected" label="Deactivated" />
                </div>
              </div>
              <div className="report-fact">
                <span className="report-fact-label">Record type</span>
                <div className="report-fact-value">User</div>
              </div>
              <div className="report-fact">
                <span className="report-fact-label">Deactivated by</span>
                <div className="report-fact-value">
                  <strong>{personName(user.deactivatedBy)}</strong>
                  {user.deactivatedBy?.email ? (
                    <span className="report-fact-sub">{user.deactivatedBy.email}</span>
                  ) : null}
                </div>
              </div>
              <div className="report-fact">
                <span className="report-fact-label">Deactivated at</span>
                <div className="report-fact-value">{formatDate(user.deactivatedAt)}</div>
              </div>
              <div className="report-fact">
                <span className="report-fact-label">User ID</span>
                <div className="report-fact-value mono">{user.ref}</div>
              </div>
            </div>
          </section>

          <section className="detail-panel reported-content-card">
            <header className="reported-content-head">
              <h2>Account</h2>
            </header>
            <div className="report-fact-list">
              <div className="report-fact">
                <span className="report-fact-label">Email</span>
                <div className="report-fact-value">{user.email || '—'}</div>
              </div>
              <div className="report-fact">
                <span className="report-fact-label">Phone</span>
                <div className="report-fact-value">{user.phone || '—'}</div>
              </div>
              <div className="report-fact">
                <span className="report-fact-label">Role</span>
                <div className="report-fact-value report-fact-badges">
                  <StatusBadge status={user.role} />
                </div>
              </div>
              <div className="report-fact">
                <span className="report-fact-label">Joined</span>
                <div className="report-fact-value">{formatDate(user.createdAt)}</div>
              </div>
            </div>
          </section>

          <section className="detail-panel reported-content-card">
            <header className="reported-content-head">
              <h2>Identity verification</h2>
            </header>
            <div className="report-fact-list">
              <div className="report-fact">
                <span className="report-fact-label">Status</span>
                <div className="report-fact-value report-fact-badges">
                  <StatusBadge status={user.isVerified ? 'verified' : 'not_verified'} />
                  {user.kycStatus && user.kycStatus !== 'approved' ? (
                    <StatusBadge status={user.kycStatus} />
                  ) : null}
                </div>
              </div>
              {kyc ? (
                <>
                  <div className="report-fact">
                    <span className="report-fact-label">Legal name</span>
                    <div className="report-fact-value">
                      <strong>
                        {[kyc.legalFirstName, kyc.legalLastName].filter(Boolean).join(' ') || '—'}
                      </strong>
                    </div>
                  </div>
                  <div className="report-fact">
                    <span className="report-fact-label">Submitted</span>
                    <div className="report-fact-value">{formatDate(kyc.submittedAt)}</div>
                  </div>
                </>
              ) : (
                <div className="report-fact">
                  <span className="report-fact-label">Record</span>
                  <div className="report-fact-value muted">No KYC record yet.</div>
                </div>
              )}
            </div>
          </section>

          <section className="detail-panel report-actions-card">
            <header className="reported-content-head">
              <h2>Actions</h2>
            </header>
            {canRestore ? (
              <div className="stacked-actions">
                <button
                  type="button"
                  className="btn primary"
                  disabled={busy}
                  onClick={() => setConfirmRestore(true)}
                >
                  Restore account
                </button>
              </div>
            ) : (
              <p className="muted">You don’t have permission to restore accounts.</p>
            )}
          </section>
        </div>
      </div>

      <ConfirmModal
        open={confirmRestore}
        title="Restore account?"
        message={`“${displayName}” will be reactivated and returned to the main users list.`}
        confirmLabel="Restore"
        busy={busy}
        onCancel={() => setConfirmRestore(false)}
        onConfirm={restore}
      />
    </div>
  );
}
