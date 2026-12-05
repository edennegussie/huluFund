import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { filterEthiopianCities } from '../data/ethiopianCities';

export default function CityTypeahead({
  value,
  onChange,
  label,
  id: idProp,
  placeholder,
  className = '',
}) {
  const { t } = useTranslation();
  const autoId = useId();
  const inputId = idProp || autoId;
  const listId = `${inputId}-list`;
  const rootRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const options = filterEthiopianCities(value, 14);

  useEffect(() => {
    function onDocPointer(e) {
      if (!rootRef.current?.contains(e.target)) setOpen(false);
    }
    document.addEventListener('mousedown', onDocPointer);
    return () => document.removeEventListener('mousedown', onDocPointer);
  }, []);

  useEffect(() => {
    setHighlight(0);
  }, [value, open]);

  function selectCity(city) {
    onChange(city);
    setOpen(false);
  }

  function onKeyDown(e) {
    if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      setOpen(true);
      return;
    }
    if (!open) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlight((i) => Math.min(i + 1, Math.max(options.length - 1, 0)));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlight((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (options[highlight]) selectCity(options[highlight]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
    }
  }

  return (
    <div className={`city-typeahead ${className}`.trim()} ref={rootRef}>
      <label className="create-field" htmlFor={inputId}>
        <span>{label}</span>
        <input
          id={inputId}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && options[highlight] ? `${listId}-opt-${highlight}` : undefined}
          autoComplete="off"
          value={value}
          placeholder={placeholder || t('create.cityPlaceholder')}
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
        />
      </label>
      {open && options.length > 0 && (
        <ul id={listId} className="city-typeahead-list" role="listbox">
          {options.map((city, index) => (
            <li key={city} role="presentation">
              <button
                type="button"
                id={`${listId}-opt-${index}`}
                role="option"
                aria-selected={index === highlight}
                className={`city-typeahead-option ${index === highlight ? 'active' : ''}`}
                onMouseEnter={() => setHighlight(index)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => selectCity(city)}
              >
                {city}
              </button>
            </li>
          ))}
        </ul>
      )}
      {open && value.trim() && options.length === 0 && (
        <div className="city-typeahead-empty" role="status">
          {t('create.cityNoMatch')}
        </div>
      )}
    </div>
  );
}
