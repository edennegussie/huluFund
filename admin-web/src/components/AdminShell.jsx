import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import AppsMenu from './AppsMenu';
import BrandName from './BrandName';
import RefLookup from './RefLookup';

const NAV_SECTIONS = [
  {
    label: null,
    items: [
      { to: '/', label: 'Overview', end: true, icon: 'overview' },
      { to: '/fundraisers', label: 'Fundraisers', icon: 'fundraisers' },
      { to: '/users', label: 'Users', icon: 'users' },
    ],
  },
  {
    label: 'Verifications',
    items: [
      {
        to: '/verifications/fundraisers',
        label: 'Fundraiser Verification',
        icon: 'fundraiser-verify',
      },
      {
        to: '/verifications/identity',
        label: 'Identity Verification',
        icon: 'kyc',
      },
    ],
  },
  {
    label: 'Moderation',
    items: [
      {
        to: '/moderation/fundraisers',
        label: 'Reported Fundraisers',
        icon: 'reports',
      },
      {
        to: '/moderation/comments',
        label: 'Reported Comments',
        icon: 'comments',
      },
    ],
  },
  {
    label: 'Communication',
    items: [{ to: '/messages', label: 'Messages', icon: 'messages' }],
  },
  {
    label: 'Administration',
    superOnly: true,
    items: [{ to: '/staff', label: 'Staff', icon: 'staff', superOnly: true }],
  },
];

function NavIcon({ name }) {
  const common = {
    width: 16,
    height: 16,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
  };

  switch (name) {
    case 'overview':
      return (
        <svg {...common}>
          <rect x="3" y="3" width="7" height="9" rx="1.5" />
          <rect x="14" y="3" width="7" height="5" rx="1.5" />
          <rect x="14" y="12" width="7" height="9" rx="1.5" />
          <rect x="3" y="16" width="7" height="5" rx="1.5" />
        </svg>
      );
    case 'reports':
      return (
        <svg {...common}>
          <path d="M12 3v12" />
          <path d="M8 11l4 4 4-4" />
          <path d="M5 21h14" />
        </svg>
      );
    case 'fundraisers':
      return (
        <svg {...common}>
          <path d="M4 20V8l8-4 8 4v12" />
          <path d="M9 20v-6h6v6" />
        </svg>
      );
    case 'fundraiser-verify':
      return (
        <svg {...common}>
          <path d="M9 11l2 2 4-4" />
          <path d="M4 20V8l8-4 8 4v12" />
        </svg>
      );
    case 'comments':
      return (
        <svg {...common}>
          <path d="M21 15a3 3 0 0 1-3 3H8l-5 3V6a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3z" />
        </svg>
      );
    case 'users':
      return (
        <svg {...common}>
          <circle cx="9" cy="8" r="3.2" />
          <path d="M2.5 19a6.5 6.5 0 0 1 13 0" />
          <circle cx="17.5" cy="9" r="2.4" />
          <path d="M16 19a5 5 0 0 1 5.5-4.2" />
        </svg>
      );
    case 'kyc':
      return (
        <svg {...common}>
          <rect x="3" y="5" width="18" height="14" rx="2" />
          <circle cx="9" cy="12" r="2.2" />
          <path d="M14 10.5h5M14 13.5h3.5" />
        </svg>
      );
    case 'messages':
      return (
        <svg {...common}>
          <path d="M4 5h16v11H8l-4 3z" />
          <path d="M8 9h8M8 12h5" />
        </svg>
      );
    case 'staff':
      return (
        <svg {...common}>
          <path d="M12 3l2.2 4.5L19 8.2l-3.5 3.4.8 4.9L12 14.8 7.7 16.5l.8-4.9L5 8.2l4.8-.7z" />
        </svg>
      );
    default:
      return null;
  }
}

function initials(user) {
  const a = (user?.firstName || '').trim().charAt(0);
  const b = (user?.lastName || '').trim().charAt(0);
  return `${a}${b}`.toUpperCase() || 'HF';
}

export default function AdminShell() {
  const { user, signOut, isSuperAdmin } = useAuth();
  const navigate = useNavigate();

  const sections = NAV_SECTIONS.filter((section) => !section.superOnly || isSuperAdmin).map(
    (section) => ({
      ...section,
      items: section.items.filter((item) => !item.superOnly || isSuperAdmin),
    })
  );

  return (
    <div className="admin-shell">
      <aside className="admin-sidebar">
        <div className="sidebar-brand">
          <div className="sidebar-logo-wrap">
            <img src="/logo.svg" alt="" className="sidebar-logo" />
          </div>
          <div className="sidebar-brand-text">
            <BrandName />
            <p className="sidebar-eyebrow">Ops console</p>
          </div>
        </div>

        <nav className="sidebar-nav" aria-label="Admin">
          {sections.map((section, index) => (
            <div
              key={section.label || `section-${index}`}
              className={`nav-section${section.label ? '' : ' nav-section-plain'}`}
            >
              {section.label ? <p className="nav-section-label">{section.label}</p> : null}
              <div className="nav-section-links">
                {section.items.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
                  >
                    <span className="nav-icon">
                      <NavIcon name={item.icon} />
                    </span>
                    <span className="nav-label">{item.label}</span>
                  </NavLink>
                ))}
              </div>
            </div>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-user-card">
            <div className="sidebar-avatar" aria-hidden>
              {initials(user)}
            </div>
            <div className="sidebar-user">
              <strong>
                {user?.firstName} {user?.lastName}
              </strong>
              <span>{String(user?.role || '').replace(/_/g, ' ')}</span>
            </div>
          </div>
          <button
            type="button"
            className="btn ghost block sidebar-signout"
            onClick={() => {
              signOut();
              navigate('/signin');
            }}
          >
            Sign out
          </button>
        </div>
      </aside>

      <div className="admin-main">
        <div className="admin-topbar">
          <RefLookup />
          <div className="admin-topbar-spacer" />
          <AppsMenu />
        </div>
        <Outlet />
      </div>
    </div>
  );
}
