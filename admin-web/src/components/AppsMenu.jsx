import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';

function GridIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden
    >
      <rect x="3" y="3" width="5" height="5" rx="1" />
      <rect x="10" y="3" width="5" height="5" rx="1" />
      <rect x="17" y="3" width="5" height="5" rx="1" />
      <rect x="3" y="10" width="5" height="5" rx="1" />
      <rect x="10" y="10" width="5" height="5" rx="1" />
      <rect x="17" y="10" width="5" height="5" rx="1" />
      <rect x="3" y="17" width="5" height="5" rx="1" />
      <rect x="10" y="17" width="5" height="5" rx="1" />
      <rect x="17" y="17" width="5" height="5" rx="1" />
    </svg>
  );
}

function RecycleIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M3 6h18" />
      <path d="M8 6V4h8v2" />
      <path d="M19 6l-1 14H6L5 6" />
      <path d="M10 11v6M14 11v6" />
    </svg>
  );
}

function UsersOffIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <circle cx="9" cy="8" r="3.2" />
      <path d="M2.5 19a6.5 6.5 0 0 1 13 0" />
      <path d="M16 8l5 5M21 8l-5 5" />
    </svg>
  );
}

/**
 * Top-right apps launcher (grid).
 */
export default function AppsMenu() {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    function onPointerDown(e) {
      if (rootRef.current && !rootRef.current.contains(e.target)) {
        setOpen(false);
      }
    }
    function onKey(e) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className="apps-menu" ref={rootRef}>
      <button
        type="button"
        className={`apps-menu-trigger${open ? ' is-open' : ''}`}
        aria-label="Apps menu"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <GridIcon />
      </button>
      {open ? (
        <div className="apps-menu-panel" role="menu">
          <Link
            to="/recycle-bin"
            className="apps-menu-item"
            role="menuitem"
            onClick={() => setOpen(false)}
          >
            <span className="apps-menu-item-icon">
              <RecycleIcon />
            </span>
            <span>Recycle bin</span>
          </Link>
          <Link
            to="/deactivated-users"
            className="apps-menu-item"
            role="menuitem"
            onClick={() => setOpen(false)}
          >
            <span className="apps-menu-item-icon">
              <UsersOffIcon />
            </span>
            <span>Deactivated users</span>
          </Link>
        </div>
      ) : null}
    </div>
  );
}
