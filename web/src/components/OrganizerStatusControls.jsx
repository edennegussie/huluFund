import { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../api/client';
import {
  canOrganizerChangeStatus,
  organizerNextStatuses,
  statusActionKey,
} from '../utils/fundraiserStatus';

function SaveIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M5 3.75h11.2L19.5 7v13.25H5V3.75Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path
        d="M8 3.75v5.5h7.5V3.75"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path
        d="M8 17.5h8"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

function SpinnerIcon() {
  return (
    <svg className="organizer-status-spinner" width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="12" r="8.25" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2.2" />
      <path
        d="M20.25 12a8.25 8.25 0 0 0-8.25-8.25"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

export default function OrganizerStatusControls({
  fundraiser,
  onUpdated,
  layout = 'stack',
}) {
  const { t } = useTranslation();
  const selectId = useId();
  const [selected, setSelected] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setSelected('');
    setError('');
    setSaved(false);
  }, [fundraiser?.id, fundraiser?.status]);

  useEffect(() => {
    if (!saved) return undefined;
    const timer = window.setTimeout(() => setSaved(false), 2200);
    return () => window.clearTimeout(timer);
  }, [saved]);

  if (!fundraiser?.id || fundraiser.deletedAt) return null;
  if (fundraiser.closedByStaff) {
    return (
      <p className="meta organizer-status-locked">{t('myFundraisers.statusLocked.closedByStaff')}</p>
    );
  }
  if (!canOrganizerChangeStatus(fundraiser.status)) {
    if (['under_review', 'removed'].includes(fundraiser.status)) {
      return (
        <p className="meta organizer-status-locked">
          {t(`myFundraisers.statusLocked.${fundraiser.status}`)}
        </p>
      );
    }
    return null;
  }

  const next = organizerNextStatuses(fundraiser.status);
  const canSave = Boolean(selected) && selected !== fundraiser.status && !busy;
  const statusLabel = t(`myFundraisers.statusLabel.${fundraiser.status}`, {
    defaultValue: fundraiser.status,
  });

  async function saveStatus() {
    if (!canSave) return;
    setBusy(true);
    setError('');
    setSaved(false);
    try {
      const data = await api(`/api/fundraisers/${fundraiser.id}`, {
        method: 'PATCH',
        auth: true,
        body: { status: selected },
      });
      onUpdated?.(data.fundraiser);
      setSelected('');
      setSaved(true);
    } catch (err) {
      setError(err.data?.error || err.message || t('myFundraisers.statusChangeFailed'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className={`organizer-status-controls organizer-status-controls--${layout}`}
      data-status={fundraiser.status}
    >
      <div className="organizer-status-header">
        <span className="organizer-status-eyebrow">{t('myFundraisers.currentStatus')}</span>
        <span
          className={`organizer-status-badge organizer-status-badge--${fundraiser.status}`}
        >
          {statusLabel}
        </span>
      </div>

      <div className="organizer-status-change">
        <label className="organizer-status-change-label" htmlFor={selectId}>
          {t('myFundraisers.changeStatus')}
        </label>
        <div className="organizer-status-change-row">
          <select
            id={selectId}
            className={`organizer-status-select${selected ? ' is-selected' : ''}`}
            value={selected}
            disabled={busy}
            onChange={(e) => {
              setSelected(e.target.value);
              setError('');
              setSaved(false);
            }}
          >
            <option value="">{t('myFundraisers.changeStatusPlaceholder')}</option>
            {next.map((status) => (
              <option key={status} value={status}>
                {t(`myFundraisers.statusAction.${statusActionKey(fundraiser.status, status)}`)}
              </option>
            ))}
          </select>
          <button
            type="button"
            className={`organizer-status-save${canSave ? ' is-ready' : ''}${busy ? ' is-busy' : ''}`}
            disabled={!canSave}
            aria-label={t('myFundraisers.saveStatus')}
            title={t('myFundraisers.saveStatus')}
            onClick={saveStatus}
          >
            {busy ? <SpinnerIcon /> : <SaveIcon />}
          </button>
        </div>
      </div>

      {saved ? (
        <p className="organizer-status-saved" role="status">
          {t('myFundraisers.statusSaved')}
        </p>
      ) : null}
      {error ? <p className="error organizer-status-error">{error}</p> : null}
    </div>
  );
}
