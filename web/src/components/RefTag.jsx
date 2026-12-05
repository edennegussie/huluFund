import { useState } from 'react';
import { useTranslation } from 'react-i18next';

/** Human-readable reference (e.g. FR-100023) users can quote to support; click to copy. */
export default function RefTag({ value, label }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  if (!value) return null;

  async function copy(e) {
    e.preventDefault();
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    } catch {
      /* clipboard unavailable — the reference stays selectable */
    }
  }

  return (
    <span className="ref-field">
      {label ? <span>{label}</span> : null}
      <button type="button" className="ref-tag" onClick={copy} title={t('ref.copy')}>
        {copied ? t('ref.copied') : value}
      </button>
    </span>
  );
}
