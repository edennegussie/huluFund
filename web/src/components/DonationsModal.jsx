import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../api/client';
import { money } from '../utils/money';
import { timeAgoShort } from '../utils/timeAgo';
import { formatCount } from '../utils/formatCount';

function HeartGiftIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M12 20.4s-6.2-3.9-8.4-6.8C1.8 11.2 2.2 8.1 4.4 6.7c1.7-1.1 3.9-.7 5.2.7L12 9.7l2.4-2.3c1.3-1.4 3.5-1.8 5.2-.7 2.2 1.4 2.6 4.5.8 6.9C18.2 16.5 12 20.4 12 20.4z"
        fill="currentColor"
        opacity="0.85"
      />
    </svg>
  );
}

function donorInitial(name) {
  const text = String(name || '').trim();
  if (!text || /^anonymous$/i.test(text)) return '';
  return text[0].toUpperCase();
}

export default function DonationsModal({ open, onClose, fundraiser, initialDonations = [] }) {
  const { t } = useTranslation();
  const titleId = useId();
  const closeRef = useRef(null);
  const [tab, setTab] = useState('all');
  const [donations, setDonations] = useState(initialDonations);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return undefined;

    setTab('all');
    setError('');
    setDonations(initialDonations);

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const focusTimer = window.setTimeout(() => closeRef.current?.focus(), 0);

    function onKey(e) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.clearTimeout(focusTimer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, onClose, initialDonations]);

  useEffect(() => {
    if (!open || !fundraiser?.id) return undefined;
    let cancelled = false;
    setLoading(true);
    setError('');

    api(`/api/fundraisers/${fundraiser.id}/donations?sort=${tab}&limit=50`)
      .then((res) => {
        if (!cancelled) setDonations(res.donations || []);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || t('donationsModal.loadError'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, fundraiser?.id, tab, t]);

  if (!open || !fundraiser) return null;

  const donatePath = `/donate/${fundraiser.slug}`;
  const countLabel = formatCount(fundraiser.donorCount || donations.length || 0);

  return (
    <div className="donations-modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="donations-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="donations-modal-header">
          <div className="donations-modal-title-row">
            <h2 id={titleId} className="donations-modal-title">
              {t('donationsModal.title')}
            </h2>
            <span className="donations-modal-count">{countLabel}</span>
            <button
              ref={closeRef}
              type="button"
              className="donations-modal-close"
              onClick={onClose}
              aria-label={t('share.close')}
            >
              ×
            </button>
          </div>

          <div className="donations-modal-tabs" role="tablist" aria-label={t('donationsModal.title')}>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'all'}
              className={`donations-modal-tab${tab === 'all' ? ' is-active' : ''}`}
              onClick={() => setTab('all')}
            >
              {t('donationsModal.tabAll')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'top'}
              className={`donations-modal-tab${tab === 'top' ? ' is-active' : ''}`}
              onClick={() => setTab('top')}
            >
              {t('donationsModal.tabTop')}
            </button>
          </div>
        </header>

        <div className="donations-modal-body">
          {loading && !donations.length ? (
            <p className="meta donations-modal-status">{t('donationsModal.loading')}</p>
          ) : null}
          {error ? <p className="error donations-modal-status">{error}</p> : null}
          {!loading && !error && !donations.length ? (
            <p className="meta donations-modal-status">{t('donationsModal.empty')}</p>
          ) : null}

          <ul className="donations-modal-list">
            {donations.map((d) => {
              const anonymous = d.isAnonymous || /^anonymous$/i.test(d.donorName || '');
              const initial = donorInitial(d.donorName);
              return (
                <li key={d.id} className="donations-modal-item">
                  <div
                    className={`donations-modal-avatar${anonymous ? ' is-anon' : ''}`}
                    aria-hidden
                  >
                    {anonymous ? <HeartGiftIcon /> : <span>{initial || 'H'}</span>}
                  </div>
                  <div className="donations-modal-item-copy">
                    <p className="donations-modal-name">
                      {anonymous || !d.donorName ? t('donationsModal.anonymous') : d.donorName}
                    </p>
                    <p className="donations-modal-meta">
                      <strong>{money(d.amount, d.currency)}</strong>
                      {d.createdAt ? (
                        <>
                          <span aria-hidden> · </span>
                          <span>{timeAgoShort(d.createdAt, t)}</span>
                        </>
                      ) : null}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>

        <footer className="donations-modal-footer">
          <Link to={donatePath} className="donations-modal-cta" onClick={onClose}>
            {t('donationsModal.donateNow')}
          </Link>
        </footer>
      </div>
    </div>
  );
}
