import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

const LANGUAGES = [
  { code: 'en', short: 'EN', native: 'English', label: 'English' },
  { code: 'am', short: 'አማ', native: 'አማርኛ', label: 'Amharic' },
  { code: 'om', short: 'OM', native: 'Afaan Oromoo', label: 'Afaan Oromoo' },
];

export default function LanguageSwitcher({ variant = 'desktop' }) {
  const { i18n, t } = useTranslation();
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);

  const current =
    LANGUAGES.find((l) => i18n.language?.startsWith(l.code)) || LANGUAGES[0];

  useEffect(() => {
    function onDocClick(e) {
      if (!rootRef.current?.contains(e.target)) setOpen(false);
    }
    function onKey(e) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  function selectLang(code) {
    i18n.changeLanguage(code);
    localStorage.setItem('hulufund_locale', code);
    setOpen(false);
  }

  if (variant === 'mobile') {
    return (
      <div className="lang-mobile">
        <p className="lang-mobile-label">{t('nav.language')}</p>
        <div className="lang-mobile-grid" role="listbox" aria-label={t('nav.language')}>
          {LANGUAGES.map((lang) => {
            const active = current.code === lang.code;
            return (
              <button
                key={lang.code}
                type="button"
                role="option"
                aria-selected={active}
                className={`lang-mobile-chip ${active ? 'active' : ''}`}
                onClick={() => selectLang(lang.code)}
              >
                <span className="lang-chip-code">{lang.short}</span>
                <span className="lang-chip-name">{lang.native}</span>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className={`lang-switcher ${open ? 'open' : ''}`} ref={rootRef}>
      <button
        type="button"
        className="lang-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={t('nav.language')}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="lang-globe" aria-hidden>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
            <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.8" />
            <path
              d="M3.5 12h17M12 3c2.5 2.8 3.8 5.8 3.8 9s-1.3 6.2-3.8 9c-2.5-2.8-3.8-5.8-3.8-9s1.3-6.2 3.8-9z"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
          </svg>
        </span>
        <span className="lang-trigger-code">{current.short}</span>
        <span className="lang-caret" aria-hidden>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none">
            <path
              d="M6 9l6 6 6-6"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
      </button>

      {open && (
        <div className="lang-menu" role="listbox" aria-label={t('nav.language')}>
          <p className="lang-menu-title">{t('nav.language')}</p>
          {LANGUAGES.map((lang) => {
            const active = current.code === lang.code;
            return (
              <button
                key={lang.code}
                type="button"
                role="option"
                aria-selected={active}
                className={`lang-option ${active ? 'active' : ''}`}
                onClick={() => selectLang(lang.code)}
              >
                <span className="lang-option-main">
                  <span className="lang-option-native">{lang.native}</span>
                  <span className="lang-option-meta">{lang.label}</span>
                </span>
                {active && (
                  <span className="lang-check" aria-hidden>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                      <path
                        d="M5 12.5l5 5L19 7"
                        stroke="currentColor"
                        strokeWidth="2.4"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
