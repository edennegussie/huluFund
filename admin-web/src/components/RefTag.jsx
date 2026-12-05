import { useState } from 'react';

/** Human-readable reference (e.g. FR-100023); click to copy for support and debugging. */
export default function RefTag({ value, label }) {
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
      /* clipboard unavailable (e.g. insecure origin) — the reference stays selectable */
    }
  }

  const tag = (
    <button type="button" className="ref-tag" onClick={copy} title="Copy reference">
      {copied ? 'Copied' : value}
    </button>
  );
  if (!label) return tag;
  return (
    <span className="ref-field">
      {label} {tag}
    </span>
  );
}
