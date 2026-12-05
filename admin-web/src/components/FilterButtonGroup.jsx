/**
 * Visible grouped filter buttons (replaces toolbar <select> filters).
 */
export default function FilterButtonGroup({ options, value, onChange, 'aria-label': ariaLabel }) {
  return (
    <div className="filter-button-group" role="group" aria-label={ariaLabel || 'Filters'}>
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          className={`filter-button${value === opt.value ? ' is-active' : ''}`}
          aria-pressed={value === opt.value}
          onClick={() => onChange(opt.value)}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}
