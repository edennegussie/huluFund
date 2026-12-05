import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import RefTag from './RefTag';

export const FUNDRAISER_REPORT_REASONS = [
  'fraud',
  'misleading',
  'inappropriate',
  'hate',
  'spam',
  'illegal',
  'other',
];

export const COMMENT_REPORT_REASONS = [
  'harassment',
  'hate',
  'spam',
  'inappropriate',
  'misinformation',
  'other',
];

function CheckIcon() {
  return (
    <svg width="32" height="32" viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="12" r="10" fill="currentColor" opacity="0.12" />
      <path
        d="M7.6 12.3l3 3 5.8-6.2"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function WarningIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M12 3.6 2.8 19.2h18.4L12 3.6Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path d="M12 10v4.2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="12" cy="17.2" r="1" fill="currentColor" />
    </svg>
  );
}

function ChevronIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M6.5 9.5 12 15l5.5-5.5"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function ReportModal({
  open,
  onClose,
  targetType = 'fundraiser',
  fundraiserId,
  commentId,
  nextPath,
}) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const isFundraiser = targetType === 'fundraiser';
  const reasons = isFundraiser ? FUNDRAISER_REPORT_REASONS : COMMENT_REPORT_REASONS;
  const titleId = useId();
  const selectId = useId();
  const errorId = useId();
  const closeRef = useRef(null);

  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [selectError, setSelectError] = useState(false);
  const [done, setDone] = useState(false);
  const [reportRef, setReportRef] = useState('');

  useEffect(() => {
    if (!open) return undefined;

    setReason('');
    setDetails('');
    setBusy(false);
    setError('');
    setSelectError(false);
    setDone(false);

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
  }, [open, onClose, targetType, fundraiserId, commentId]);

  if (!open) return null;

  const detailsRequired = reason === 'other';
  const showDetails = reason === 'other';

  async function onSubmit(e) {
    e.preventDefault();
    setError('');
    setSelectError(false);
    if (!user) return;
    if (!reason) {
      setSelectError(true);
      return;
    }
    if (detailsRequired && details.trim().length < 10) {
      setError(t('report.otherRequired'));
      return;
    }

    setBusy(true);
    try {
      const path = isFundraiser
        ? `/api/fundraisers/${fundraiserId}/report`
        : `/api/fundraisers/${fundraiserId}/comments/${commentId}/report`;
      const trimmed = details.trim();
      const res = await api(path, {
        method: 'POST',
        auth: true,
        body: {
          reason,
          details: trimmed || undefined,
        },
      });
      setDone(true);
      setReportRef(res?.report?.ref || '');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="hf-report-backdrop" role="presentation" onClick={onClose}>
      <div
        className="hf-report-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="hf-report-header">
          <h2 id={titleId} className="hf-report-title">
            {t('report.submitTitle')}
          </h2>
          <button
            ref={closeRef}
            type="button"
            className="hf-report-close"
            onClick={onClose}
            aria-label={t('share.close')}
          >
            ×
          </button>
        </header>

        <div className="hf-report-body">
          {!user ? (
            <div className="hf-report-panel">
              <p className="hf-report-lead">
                {isFundraiser ? t('report.fundraiserSignInPrompt') : t('report.signInPrompt')}
              </p>
              <div className="hf-report-actions">
                <Link
                  className="hf-report-submit"
                  to={`/signin?next=${encodeURIComponent(nextPath || '/')}`}
                >
                  {t('nav.signIn')}
                </Link>
              </div>
            </div>
          ) : done ? (
            <div className="hf-report-panel hf-report-panel--success">
              <div className="hf-report-success-icon" aria-hidden>
                <CheckIcon />
              </div>
              <h3 className="hf-report-success-title">{t('report.thanksTitle')}</h3>
              <p className="hf-report-lead">
                {isFundraiser ? t('report.thanks') : t('report.commentThanks')}
              </p>
              <RefTag value={reportRef} label={t('ref.report')} />
              <button type="button" className="hf-report-submit" onClick={onClose}>
                {t('report.done')}
              </button>
            </div>
          ) : (
            <form className="hf-report-form" onSubmit={onSubmit} noValidate>
              <p className="hf-report-lead">
                {t('report.standardsLead')}{' '}
                <Link to="/terms" className="hf-report-link" onClick={onClose}>
                  {t('report.communityStandards')}
                </Link>
                .
              </p>

              <div className={`hf-report-select-field${selectError ? ' is-error' : ''}`}>
                <label className="hf-report-select-label" htmlFor={selectId}>
                  {t('report.issueLabel')}
                </label>
                <div className="hf-report-select-wrap">
                  <select
                    id={selectId}
                    className="hf-report-select"
                    value={reason}
                    aria-invalid={selectError}
                    aria-describedby={selectError ? errorId : undefined}
                    onChange={(e) => {
                      setReason(e.target.value);
                      setSelectError(false);
                      setError('');
                    }}
                  >
                    <option value="">{t('report.selectOption')}</option>
                    {reasons.map((key) => (
                      <option key={key} value={key}>
                        {t(`report.reasons.${key}`)}
                      </option>
                    ))}
                  </select>
                  <span className="hf-report-select-chevron" aria-hidden>
                    <ChevronIcon />
                  </span>
                </div>
              </div>

              {selectError ? (
                <p id={errorId} className="hf-report-field-error" role="alert">
                  <WarningIcon />
                  <span>{t('report.pickReason')}</span>
                </p>
              ) : null}

              {showDetails ? (
                <label className="hf-report-details">
                  <span className="hf-report-details-label">{t('report.detailsLabel')}</span>
                  <textarea
                    value={details}
                    onChange={(e) => setDetails(e.target.value)}
                    rows={3}
                    maxLength={2000}
                    placeholder={
                      isFundraiser
                        ? t('report.detailsPlaceholder')
                        : t('report.commentDetailsPlaceholder')
                    }
                    required={detailsRequired}
                  />
                </label>
              ) : null}

              {error ? <p className="hf-report-field-error">{error}</p> : null}

              <button type="submit" className="hf-report-submit" disabled={busy}>
                {busy ? t('report.sending') : t('report.submit')}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
