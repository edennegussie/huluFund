import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, formatDate, formatMoney, mediaUrl, safeExternalUrl } from '../api/client';
import FundraiserLifecycleActions from '../components/FundraiserLifecycleActions';
import StatusBadge from '../components/StatusBadge';
import RefTag from '../components/RefTag';

export default function FundraiserDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const backTo = '/fundraisers';
  const backLabel = 'Back to fundraisers';
  const [payload, setPayload] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async ({ silent = false } = {}) => {
    setError('');
    if (!silent) setLoading(true);
    try {
      setPayload(await api(`/api/admin/fundraisers/${id}`));
    } catch (err) {
      setError(err.message);
      if (!silent) setPayload(null);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  async function patch(body) {
    setBusy(true);
    setError('');
    try {
      await api(`/api/admin/fundraisers/${id}`, { method: 'PATCH', body });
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
        <p className="muted">Loading fundraiser…</p>
      </div>
    );
  }

  if (!payload?.fundraiser) {
    return (
      <div className="page">
        <p className="form-error">{error || 'Fundraiser not found.'}</p>
        <Link to={backTo} className="btn ghost sm">
          {backLabel}
        </Link>
      </div>
    );
  }

  const { fundraiser, updates, recentDonations, comments, verificationDocs } = payload;
  const cover = mediaUrl(fundraiser.coverImageUrl);
  const location = [fundraiser.locationCommunity, fundraiser.locationCity, fundraiser.locationCountry]
    .filter(Boolean)
    .join(', ');

  return (
    <div className="page fundraiser-readonly">
      <header className="page-header">
        <div>
          <h1>{fundraiser.title}</h1>
          <div className="ref-row">
            <RefTag label="Fundraiser ID" value={fundraiser.ref} />
            <RefTag label="Organizer" value={fundraiser.organizer?.ref} />
          </div>
          <p className="muted page-sub">
            Staff preview — public donate actions are not available here.
          </p>
        </div>
        <div className="action-row">
          <button type="button" className="btn ghost sm" onClick={() => navigate(backTo)}>
            {backLabel}
          </button>
        </div>
      </header>

      {error ? <p className="form-error">{error}</p> : null}

      <div className="readonly-banner">
        <StatusBadge status={fundraiser.status} />
        <StatusBadge status={fundraiser.isVerified ? 'verified' : 'not_verified'} />
        {fundraiser.deletedAt ? <StatusBadge status="deleted" /> : null}
        <span className="muted mono">{fundraiser.slug}</span>
      </div>

      <div className="fundraiser-content-split">
        <div className="fundraiser-col">
          <section className="detail-panel fundraiser-main">
            {cover ? (
              <img className="fundraiser-cover" src={cover} alt="" />
            ) : (
              <div className="fundraiser-cover fundraiser-cover-empty">No cover image</div>
            )}

            <div className="fundraiser-progress">
              <strong>
                {formatMoney(fundraiser.amountRaised, fundraiser.currency)} raised of{' '}
                {formatMoney(fundraiser.goalAmount, fundraiser.currency)}
              </strong>
              <div className="progress-track" aria-hidden>
                <div
                  className="progress-fill"
                  style={{ width: `${fundraiser.progressPercent || 0}%` }}
                />
              </div>
              <span className="muted">
                {fundraiser.progressPercent || 0}% · {fundraiser.donorCount || 0} donations
              </span>
            </div>

            {fundraiser.summary ? <p className="fundraiser-summary">{fundraiser.summary}</p> : null}
            <div className="fundraiser-story">{fundraiser.story}</div>

            {(fundraiser.media || []).length > 0 ? (
              <div className="fundraiser-media">
                <h3>Media</h3>
                <div className="fundraiser-media-grid">
                  {fundraiser.media.map((item) =>
                    item.type === 'youtube' || /youtu/i.test(item.url || '') ? (
                      <a
                        key={item.id}
                        className="media-chip"
                        href={safeExternalUrl(item.url)}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Video{item.caption ? `: ${item.caption}` : ''}
                      </a>
                    ) : (
                      <img key={item.id} src={mediaUrl(item.url)} alt={item.caption || ''} />
                    )
                  )}
                </div>
              </div>
            ) : null}
          </section>

          <section className="detail-panel">
            <h2>Updates</h2>
            {updates?.length ? (
              <ul className="readonly-list">
                {updates.map((u) => (
                  <li key={u.id}>
                    <strong>{u.title}</strong>
                    <span className="clamp">{u.body}</span>
                    <time className="muted">{formatDate(u.createdAt)}</time>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">No updates posted.</p>
            )}
          </section>

          <div className="fundraiser-lower-split">
            <div className="fundraiser-col">
              <section className="detail-panel">
                <h2>Details</h2>
                <dl className="detail-list">
                  <div>
                    <dt>Created by</dt>
                    <dd>
                      {fundraiser.organizer.firstName} {fundraiser.organizer.lastName}
                      <br />
                      <span className="muted">{fundraiser.organizer.email}</span>
                    </dd>
                  </div>
                  <div>
                    <dt>Category</dt>
                    <dd>
                      {fundraiser.categoryName || fundraiser.categorySlug || '—'}
                      {fundraiser.categoryOther ? ` · ${fundraiser.categoryOther}` : ''}
                    </dd>
                  </div>
                  <div>
                    <dt>Beneficiary</dt>
                    <dd>
                      {fundraiser.beneficiaryName || '—'}
                      {fundraiser.beneficiaryType ? (
                        <span className="muted">
                          {' '}
                          ({String(fundraiser.beneficiaryType).replace(/_/g, ' ')})
                        </span>
                      ) : null}
                    </dd>
                  </div>
                  <div>
                    <dt>Location</dt>
                    <dd>{location || '—'}</dd>
                  </div>
                  <div>
                    <dt>Published</dt>
                    <dd>{formatDate(fundraiser.publishedAt)}</dd>
                  </div>
                  <div>
                    <dt>Updated</dt>
                    <dd>
                      {formatDate(fundraiser.updatedAt)}
                      {fundraiser.updatedBy
                        ? ` · ${[fundraiser.updatedBy.firstName, fundraiser.updatedBy.lastName]
                            .filter(Boolean)
                            .join(' ') || fundraiser.updatedBy.email || fundraiser.updatedBy.id}`
                        : ''}
                    </dd>
                  </div>
                  {fundraiser.deletedAt ? (
                    <div>
                      <dt>Deleted</dt>
                      <dd>
                        {formatDate(fundraiser.deletedAt)}
                        {fundraiser.deletedBy
                          ? ` · ${[fundraiser.deletedBy.firstName, fundraiser.deletedBy.lastName]
                              .filter(Boolean)
                              .join(' ') || fundraiser.deletedBy.email || fundraiser.deletedBy.id}`
                          : ''}
                      </dd>
                    </div>
                  ) : null}
                  <div>
                    <dt>Open reports</dt>
                    <dd>{fundraiser.reportCount}</dd>
                  </div>
                  <div>
                    <dt>Verified</dt>
                    <dd>{fundraiser.isVerified ? 'Yes' : 'No'}</dd>
                  </div>
                </dl>
              </section>

              <section className="detail-panel">
                <h2>Documents</h2>
                {verificationDocs?.length ? (
                  <div className="doc-grid">
                    {verificationDocs.map((d) => (
                      <a key={d.id} href={mediaUrl(d.fileUrl)} target="_blank" rel="noreferrer">
                        {d.fileName || 'Document'}
{d.isPublic ? ' · Public' : ' · Private'}
                      </a>
                    ))}
                  </div>
                ) : (
                  <p className="muted">No documents.</p>
                )}
              </section>

              <section className="detail-panel">
                <h2>Comments</h2>
                {comments?.length ? (
                  <ul className="readonly-list">
                    {comments.map((c) => (
                      <li key={c.id}>
                        <strong>
                          {c.author
                            ? `${c.author.firstName} ${c.author.lastName}`
                            : 'Deleted user'}
                          {c.isHidden ? ' · hidden' : ''}
                        </strong>
                        <span className="clamp">{c.body}</span>
                        <time className="muted">{formatDate(c.createdAt)}</time>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="muted">No comments.</p>
                )}
              </section>
            </div>

            <div className="fundraiser-col">
              <section className="detail-panel">
                <h2>Recent donations</h2>
                {recentDonations?.length ? (
                  <ul className="readonly-list">
                    {recentDonations.map((d) => (
                      <li key={d.id}>
                        <strong>{formatMoney(d.amount, d.currency)}</strong>
                        <span>
                          {d.donorName || 'Anonymous'}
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
          </div>
        </div>

        <div className="fundraiser-col">
          <FundraiserLifecycleActions
            fundraiser={fundraiser}
            busy={busy}
            onPatch={patch}
            showStatusControl
          />
        </div>
      </div>
    </div>
  );
}
