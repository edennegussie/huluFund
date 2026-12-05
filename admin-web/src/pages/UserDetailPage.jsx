import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, formatDate, formatMoney, mediaUrl } from '../api/client';
import ConfirmModal from '../components/ConfirmModal';
import StatusBadge from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { canDo } from '../lib/capabilities';
import RefTag from '../components/RefTag';

export default function UserDetailPage() {
  const { id: urlKey } = useParams();
  const navigate = useNavigate();
  const { user: me } = useAuth();
  const [payload, setPayload] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [confirmAccount, setConfirmAccount] = useState(false);

  const load = useCallback(async ({ silent = false } = {}) => {
    setError('');
    if (!silent) setLoading(true);
    try {
      setPayload(await api(`/api/admin/users/${urlKey}`));
    } catch (err) {
      setError(err.message);
      if (!silent) setPayload(null);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [urlKey]);

  useEffect(() => {
    load();
  }, [load]);

  async function patch(body) {
    setBusy(true);
    setError('');
    try {
      await api(`/api/admin/users/${urlKey}`, { method: 'PATCH', body });
      await load({ silent: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="page">
        <p className="muted">Loading user…</p>
      </div>
    );
  }

  if (!payload?.user) {
    return (
      <div className="page">
        <p className="form-error">{error || 'User not found.'}</p>
        <Link to="/users" className="btn ghost sm">
          Back to users
        </Link>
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
          <p className="muted page-sub">Member profile — staff preview of account activity.</p>
        </div>
        <div className="action-row">
          <button type="button" className="btn ghost sm" onClick={() => navigate('/users')}>
            Back to users
          </button>
        </div>
      </header>

      {error ? <p className="form-error">{error}</p> : null}

      <div className="readonly-banner">
        <StatusBadge status={user.isActive ? 'active' : 'rejected'} label={user.isActive ? 'Active' : 'Deactivated'} />
        <StatusBadge status={user.kycStatus || 'not_started'} />
        <StatusBadge status={user.role} />
        <span className="muted mono">{user.ref}</span>
      </div>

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
            <h2>Profile</h2>
            <dl className="detail-list">
              <div>
                <dt>Email</dt>
                <dd>
                  {user.email || '—'}
                  {user.emailVerified ? (
                    <span className="muted"> · verified</span>
                  ) : (
                    <span className="muted"> · not verified</span>
                  )}
                </dd>
              </div>
              <div>
                <dt>Phone</dt>
                <dd>
                  {user.phone || '—'}
                  {user.phoneVerified ? <span className="muted"> · verified</span> : null}
                </dd>
              </div>
              <div>
                <dt>Country</dt>
                <dd>{user.countryCode || '—'}</dd>
              </div>
              <div>
                <dt>Locale</dt>
                <dd>{user.locale || '—'}</dd>
              </div>
              <div>
                <dt>Profile visibility</dt>
                <dd>{user.profileVisibility || '—'}</dd>
              </div>
              <div>
                <dt>Joined</dt>
                <dd>{formatDate(user.createdAt)}</dd>
              </div>
              <div>
                <dt>Updated</dt>
                <dd>{formatDate(user.updatedAt)}</dd>
              </div>
              <div>
                <dt>Activity</dt>
                <dd>
                  {user.fundraiserCount ?? 0} fundraisers · {user.donationCount ?? 0} donations
                </dd>
              </div>
            </dl>
          </section>

          <section className="detail-panel">
            <h2>Fundraisers</h2>
            {fundraisers?.length ? (
              <ul className="readonly-list">
                {fundraisers.map((c) => (
                  <li key={c.id}>
                    <Link to={`/fundraisers/${c.id}`} className="user-related-link">
                      <strong>{c.title}</strong>
                    </Link>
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
                      {d.fundraiser?.id ? (
                        <Link to={`/fundraisers/${d.fundraiser.id}`} className="user-related-link">
                          {d.fundraiser.title}
                        </Link>
                      ) : (
                        'Unknown fundraiser'
                      )}
                      {d.isAnonymous ? ' · anonymous' : ''}
                      {d.message ? ` — ${d.message}` : ''}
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
              <h2>Account</h2>
            </header>

            <div className="report-fact-list">
              <div className="report-fact">
                <span className="report-fact-label">Status</span>
                <div className="report-fact-value report-fact-badges">
                  <StatusBadge
                    status={user.isActive ? 'active' : 'rejected'}
                    label={user.isActive ? 'Active' : 'Deactivated'}
                  />
                </div>
              </div>
              <div className="report-fact">
                <span className="report-fact-label">Role</span>
                <div className="report-fact-value report-fact-badges">
                  <StatusBadge status={user.role} />
                </div>
              </div>
              <div className="report-fact">
                <span className="report-fact-label">User ID</span>
                <div className="report-fact-value mono">{user.ref}</div>
              </div>
            </div>

            {canDo(me, 'users', 'deactivate') && user.isActive ? (
              <div className="stacked-actions">
                <button
                  type="button"
                  className="btn danger"
                  disabled={busy}
                  onClick={() => setConfirmAccount(true)}
                >
                  Deactivate account
                </button>
              </div>
            ) : null}

            {!user.isActive ? (
              <p className="muted">
                This account is deactivated. Open its{' '}
                <Link to={`/deactivated-users/${user.urlKey}`}>deactivated user view</Link> to restore.
              </p>
            ) : null}

            <ConfirmModal
              open={confirmAccount}
              title="Deactivate account?"
              message={`“${displayName}” will be deactivated and won’t be able to sign in. Restore later from Deactivated users in the apps menu.`}
              confirmLabel="Deactivate"
              danger
              busy={busy}
              onCancel={() => setConfirmAccount(false)}
              onConfirm={async () => {
                await patch({ isActive: false });
                setConfirmAccount(false);
              }}
            />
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
                    <span className="report-fact-label">Government ID</span>
                    <div className="report-fact-value">
                      {kyc.idDocumentFrontUrl ? (
                        <a href={mediaUrl(kyc.idDocumentFrontUrl)} target="_blank" rel="noreferrer">
                          View upload
                        </a>
                      ) : (
                        '—'
                      )}
                      {kyc.idDocumentNumber ? (
                        <span className="report-fact-sub">{kyc.idDocumentNumber}</span>
                      ) : null}
                    </div>
                  </div>
                  <div className="report-fact">
                    <span className="report-fact-label">Submitted</span>
                    <div className="report-fact-value">{formatDate(kyc.submittedAt)}</div>
                  </div>
                  <div className="report-fact">
                    <span className="report-fact-label">Reviewed</span>
                    <div className="report-fact-value">{formatDate(kyc.reviewedAt)}</div>
                  </div>
                  {kyc.rejectionReason ? (
                    <div className="report-fact">
                      <span className="report-fact-label">Notes</span>
                      <div className="report-fact-value report-fact-notes">
                        {kyc.rejectionReason}
                      </div>
                    </div>
                  ) : null}
                </>
              ) : (
                <div className="report-fact">
                  <span className="report-fact-label">Record</span>
                  <div className="report-fact-value muted">No KYC record yet.</div>
                </div>
              )}
            </div>

            {canDo(me, 'users', 'openIdentity') ? (
              <div className="stacked-actions">
                <Link className="btn ghost" to="/verifications/identity">
                  Open identity queue
                </Link>
              </div>
            ) : null}
          </section>
        </div>
      </div>
    </div>
  );
}
