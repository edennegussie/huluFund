export default function FetchSpinner({ label, className = '' }) {
  return (
    <div
      className={`fetch-spinner${className ? ` ${className}` : ''}`}
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <span className="fetch-spinner-ring" aria-hidden />
      {label ? <span className="fetch-spinner-label">{label}</span> : null}
    </div>
  );
}
