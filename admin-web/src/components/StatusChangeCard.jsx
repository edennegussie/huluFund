import { useEffect, useState } from 'react';
import StatusBadge from './StatusBadge';

function SaveIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M17 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V7l-4-4Z"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <path d="M15 3v6H9V3" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" />
      <path d="M7 13h10v8H7v-8Z" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" />
    </svg>
  );
}

/**
 * Status-style card: LABEL + badge, change heading, select + save icon.
 */
export default function StatusChangeCard({
  label = 'Status',
  title = 'Change status',
  placeholder = 'Choose a new status',
  status,
  badgeLabel,
  extraBadges = null,
  options = [],
  busy = false,
  canChange = true,
  /** When set, save stays disabled until draft differs from this value (status control). */
  compareTo = null,
  onSave,
}) {
  const [draft, setDraft] = useState('');

  useEffect(() => {
    setDraft('');
  }, [status]);

  const dirty =
    Boolean(draft) && (compareTo == null || draft !== compareTo);

  return (
    <div className="status-change-card">
      <div className="status-change-card-head">
        <span className="status-change-card-label">{label}</span>
        <StatusBadge status={status} label={badgeLabel} />
        {extraBadges}
      </div>

      {canChange ? (
        <>
          <h4 className="status-change-card-title">{title}</h4>
          <div className="status-change-card-row">
            <select
              className={`status-change-card-select${draft ? '' : ' is-placeholder'}`}
              value={draft}
              disabled={busy}
              aria-label={placeholder}
              onChange={(e) => setDraft(e.target.value)}
            >
              <option value="">{placeholder}</option>
              {options.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="status-change-card-save"
              disabled={busy || !dirty}
              title={`Save ${label.toLowerCase()}`}
              aria-label={`Save ${label.toLowerCase()}`}
              onClick={() => {
                if (!dirty) return;
                onSave?.(draft);
              }}
            >
              <SaveIcon />
            </button>
          </div>
        </>
      ) : null}
    </div>
  );
}
