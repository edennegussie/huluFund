import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext';
import LanguageSwitcher from './LanguageSwitcher';
import BrandName from './BrandName';
import BrandMark from './BrandMark';
import PageOutlet from './PageOutlet';
import { api, mediaUrl } from '../api/client';

export default function Layout() {
  const { t } = useTranslation();
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [fundraiseOpen, setFundraiseOpen] = useState(false);
  const [unreadMessages, setUnreadMessages] = useState(0);
  const accountCloseTimer = useRef(null);
  const aboutCloseTimer = useRef(null);
  const fundraiseCloseTimer = useRef(null);
  const accountRef = useRef(null);
  const aboutRef = useRef(null);
  const fundraiseRef = useRef(null);

  function clearAccountCloseTimer() {
    if (accountCloseTimer.current) {
      window.clearTimeout(accountCloseTimer.current);
      accountCloseTimer.current = null;
    }
  }

  function clearAboutCloseTimer() {
    if (aboutCloseTimer.current) {
      window.clearTimeout(aboutCloseTimer.current);
      aboutCloseTimer.current = null;
    }
  }

  function clearFundraiseCloseTimer() {
    if (fundraiseCloseTimer.current) {
      window.clearTimeout(fundraiseCloseTimer.current);
      fundraiseCloseTimer.current = null;
    }
  }

  function openAccountMenu() {
    clearAccountCloseTimer();
    setAccountOpen(true);
  }

  function scheduleCloseAccountMenu() {
    clearAccountCloseTimer();
    accountCloseTimer.current = window.setTimeout(() => setAccountOpen(false), 160);
  }

  function openAboutMenu() {
    clearAboutCloseTimer();
    setAboutOpen(true);
  }

  function scheduleCloseAboutMenu() {
    clearAboutCloseTimer();
    aboutCloseTimer.current = window.setTimeout(() => setAboutOpen(false), 160);
  }

  function openFundraiseMenu() {
    clearFundraiseCloseTimer();
    setFundraiseOpen(true);
  }

  function scheduleCloseFundraiseMenu() {
    clearFundraiseCloseTimer();
    fundraiseCloseTimer.current = window.setTimeout(() => setFundraiseOpen(false), 160);
  }

  useEffect(
    () => () => {
      clearAccountCloseTimer();
      clearAboutCloseTimer();
      clearFundraiseCloseTimer();
    },
    []
  );

  useEffect(() => {
    setMenuOpen(false);
    setAccountOpen(false);
    setAboutOpen(false);
    setFundraiseOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!user) {
      setUnreadMessages(0);
      return undefined;
    }
    let cancelled = false;

    async function syncUnread() {
      try {
        const data = await api('/api/messages/unread-count', { auth: true });
        if (!cancelled) setUnreadMessages(Number(data.count) || 0);
      } catch {
        if (!cancelled) setUnreadMessages(0);
      }
    }

    syncUnread();
    const interval = window.setInterval(syncUnread, 45000);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [user, location.pathname]);

  useEffect(() => {
    if (!accountOpen && !aboutOpen && !fundraiseOpen) return undefined;
    function onDocClick(e) {
      if (accountOpen && !accountRef.current?.contains(e.target)) setAccountOpen(false);
      if (aboutOpen && !aboutRef.current?.contains(e.target)) setAboutOpen(false);
      if (fundraiseOpen && !fundraiseRef.current?.contains(e.target)) setFundraiseOpen(false);
    }
    function onKey(e) {
      if (e.key === 'Escape') {
        setAccountOpen(false);
        setAboutOpen(false);
        setFundraiseOpen(false);
      }
    }
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [accountOpen, aboutOpen, fundraiseOpen]);

  function closeMenus() {
    setMenuOpen(false);
    setAccountOpen(false);
    setAboutOpen(false);
    setFundraiseOpen(false);
  }

  const avatarSrc = mediaUrl(user?.avatarUrl);
  const path = location.pathname;

  function navActive(to) {
    if (to === '/') return path === '/';
    return path === to || path.startsWith(`${to}/`);
  }

  function navLinkClass(to, base = 'gfm-nav-link') {
    return `${base}${navActive(to) ? ' is-active' : ''}`;
  }

  const aboutActive = navActive('/about') || navActive('/how-it-works');
  const fundraiseActive = navActive('/start');

  return (
    <>
      <header className="site-header">
        <div className="container gfm-nav">
          <Link to="/" className="brand" onClick={() => setMenuOpen(false)}>
            <BrandMark size={32} />
            <BrandName />
          </Link>

          <nav className="gfm-nav-center hide-sm" aria-label="Primary">
            {user ? (
              <Link
                to="/dashboard"
                className={navLinkClass('/dashboard')}
                aria-current={navActive('/dashboard') ? 'page' : undefined}
                onClick={() => setMenuOpen(false)}
              >
                {t('nav.hubHome')}
              </Link>
            ) : null}
            <Link
              to="/search"
              className={navLinkClass('/search', 'gfm-search-trigger')}
              aria-label={t('nav.search')}
              aria-current={navActive('/search') ? 'page' : undefined}
              onClick={() => setMenuOpen(false)}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
                <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="2" />
                <path
                  d="M20 20l-3.5-3.5"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </svg>
            </Link>
            <div
              className="gfm-nav-dropdown"
              ref={fundraiseRef}
              onMouseEnter={openFundraiseMenu}
              onMouseLeave={scheduleCloseFundraiseMenu}
            >
              <button
                type="button"
                className={`gfm-nav-link gfm-nav-dropdown-trigger${fundraiseActive || fundraiseOpen ? ' is-active' : ''}`}
                aria-expanded={fundraiseOpen}
                aria-haspopup="menu"
                onClick={() => setFundraiseOpen((v) => !v)}
              >
                {t('nav.fundraise')}
                <span className={`gfm-nav-caret ${fundraiseOpen ? 'up' : ''}`} aria-hidden>
                  ▾
                </span>
              </button>
              {fundraiseOpen && (
                <div className="gfm-nav-dropdown-menu" role="menu">
                  <Link
                    to="/start"
                    role="menuitem"
                    className={navActive('/start') ? 'is-active' : undefined}
                    aria-current={navActive('/start') ? 'page' : undefined}
                    onClick={closeMenus}
                  >
                    {t('nav.startNew')}
                  </Link>
                </div>
              )}
            </div>
            <Link
              to="/donate"
              className={navLinkClass('/donate')}
              aria-current={navActive('/donate') ? 'page' : undefined}
            >
              {t('nav.donate')}
            </Link>
            <div
              className="gfm-nav-dropdown"
              ref={aboutRef}
              onMouseEnter={openAboutMenu}
              onMouseLeave={scheduleCloseAboutMenu}
            >
              <button
                type="button"
                className={`gfm-nav-link gfm-nav-dropdown-trigger${aboutActive || aboutOpen ? ' is-active' : ''}`}
                aria-expanded={aboutOpen}
                aria-haspopup="menu"
                onClick={() => setAboutOpen((v) => !v)}
              >
                {t('nav.about')}
                <span className={`gfm-nav-caret ${aboutOpen ? 'up' : ''}`} aria-hidden>
                  ▾
                </span>
              </button>
              {aboutOpen && (
                <div className="gfm-nav-dropdown-menu" role="menu">
                  <Link
                    to="/about"
                    role="menuitem"
                    className={navActive('/about') ? 'is-active' : undefined}
                    aria-current={navActive('/about') ? 'page' : undefined}
                    onClick={closeMenus}
                  >
                    {t('nav.aboutHuluFund')}
                  </Link>
                  <Link
                    to="/how-it-works"
                    role="menuitem"
                    className={navActive('/how-it-works') ? 'is-active' : undefined}
                    aria-current={navActive('/how-it-works') ? 'page' : undefined}
                    onClick={closeMenus}
                  >
                    {t('nav.howItWorks')}
                  </Link>
                </div>
              )}
            </div>
          </nav>

          <div className="gfm-nav-right">
            {user ? (
              <div className="gfm-nav-hub-text show-sm" aria-label={t('nav.hub')}>
                <Link
                  to="/dashboard"
                  className={navLinkClass('/dashboard')}
                  aria-current={navActive('/dashboard') ? 'page' : undefined}
                  onClick={() => setMenuOpen(false)}
                >
                  {t('nav.hubHome')}
                </Link>
              </div>
            ) : null}
            <Link
              to="/search"
              className={`${navLinkClass('/search', 'gfm-search-trigger')} show-sm`}
              aria-label={t('nav.search')}
              aria-current={navActive('/search') ? 'page' : undefined}
              onClick={() => setMenuOpen(false)}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
                <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="2" />
                <path
                  d="M20 20l-3.5-3.5"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </svg>
            </Link>

            <div className="hide-sm">
              <LanguageSwitcher />
            </div>

            {user ? (
              <div
                className="gfm-account hide-sm"
                ref={accountRef}
                onMouseEnter={openAccountMenu}
                onMouseLeave={scheduleCloseAccountMenu}
              >
                <button
                  type="button"
                  className={`gfm-avatar-btn ${accountOpen ? 'is-open' : ''}`}
                  aria-expanded={accountOpen}
                  aria-haspopup="menu"
                  onClick={() => setAccountOpen((v) => !v)}
                >
                  <span className="gfm-user-icon" aria-hidden>
                    {avatarSrc ? (
                      <img src={avatarSrc} alt="" />
                    ) : (
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                        <circle cx="12" cy="8" r="3.25" stroke="currentColor" strokeWidth="1.8" />
                        <path
                          d="M5.5 19.2c1.7-3.2 4-4.8 6.5-4.8s4.8 1.6 6.5 4.8"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          strokeLinecap="round"
                        />
                      </svg>
                    )}
                    {unreadMessages > 0 ? (
                      <span className="gfm-notif-dot" aria-hidden />
                    ) : null}
                  </span>
                  <span className="gfm-account-name">{user.firstName}</span>
                  <span className={`gfm-account-caret ${accountOpen ? 'up' : ''}`} aria-hidden>
                    ▾
                  </span>
                </button>
                {accountOpen && (
                  <div className="gfm-account-menu" role="menu">
                    <Link to="/profile" role="menuitem" onClick={closeMenus}>
                      {t('accountMenu.profile')}
                    </Link>
                    <Link to="/my-fundraisers" role="menuitem" onClick={closeMenus}>
                      {t('accountMenu.fundraisers')}
                    </Link>
                    <Link to="/my-donations" role="menuitem" onClick={closeMenus}>
                      {t('accountMenu.impact')}
                    </Link>
                    <Link to="/messages" role="menuitem" onClick={closeMenus} className="gfm-menu-item-with-badge">
                      <span>{t('accountMenu.messages')}</span>
                      {unreadMessages > 0 ? (
                        <span className="gfm-menu-badge" aria-label={`${unreadMessages} unread`}>
                          {unreadMessages > 9 ? '9+' : unreadMessages}
                        </span>
                      ) : null}
                    </Link>
                    <Link to="/settings" role="menuitem" onClick={closeMenus}>
                      {t('accountMenu.settings')}
                    </Link>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        closeMenus();
                        signOut();
                        navigate('/');
                      }}
                    >
                      {t('nav.signOut')}
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="gfm-auth-links hide-sm">
                <Link
                  to="/signin"
                  className={navLinkClass('/signin')}
                  aria-current={navActive('/signin') ? 'page' : undefined}
                >
                  {t('nav.signIn')}
                </Link>
                <Link to="/signup" className="btn btn-primary gfm-signup-btn">
                  {t('nav.signUp')}
                </Link>
              </div>
            )}

            <button
              type="button"
              className={`gfm-menu-toggle${unreadMessages > 0 ? ' has-notif' : ''}`}
              aria-label="Menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((v) => !v)}
            >
              <span />
              <span />
              <span />
              {unreadMessages > 0 ? <span className="gfm-notif-dot gfm-notif-dot--menu" aria-hidden /> : null}
            </button>
          </div>
        </div>

        {menuOpen && (
          <div className="gfm-mobile-panel">
            <p className="gfm-mobile-section-label">{t('nav.fundraise')}</p>
            <Link
              to="/start"
              className={navActive('/start') ? 'is-active' : undefined}
              aria-current={navActive('/start') ? 'page' : undefined}
              onClick={() => setMenuOpen(false)}
            >
              {t('nav.startNew')}
            </Link>
            <Link
              to="/donate"
              className={navActive('/donate') ? 'is-active' : undefined}
              aria-current={navActive('/donate') ? 'page' : undefined}
              onClick={() => setMenuOpen(false)}
            >
              {t('nav.donate')}
            </Link>
            <p className="gfm-mobile-section-label">{t('nav.about')}</p>
            <Link
              to="/about"
              className={navActive('/about') ? 'is-active' : undefined}
              aria-current={navActive('/about') ? 'page' : undefined}
              onClick={() => setMenuOpen(false)}
            >
              {t('nav.aboutHuluFund')}
            </Link>
            <Link
              to="/how-it-works"
              className={navActive('/how-it-works') ? 'is-active' : undefined}
              aria-current={navActive('/how-it-works') ? 'page' : undefined}
              onClick={() => setMenuOpen(false)}
            >
              {t('nav.howItWorks')}
            </Link>
            <Link
              to="/search"
              className={navActive('/search') ? 'is-active' : undefined}
              aria-current={navActive('/search') ? 'page' : undefined}
              onClick={() => setMenuOpen(false)}
            >
              {t('nav.search')}
            </Link>
            {user ? (
              <>
                <Link
                  to="/dashboard"
                  className={navActive('/dashboard') ? 'is-active' : undefined}
                  aria-current={navActive('/dashboard') ? 'page' : undefined}
                  onClick={() => setMenuOpen(false)}
                >
                  {t('nav.hubHome')}
                </Link>
                <Link
                  to="/profile"
                  className={navActive('/profile') ? 'is-active' : undefined}
                  aria-current={navActive('/profile') ? 'page' : undefined}
                  onClick={() => setMenuOpen(false)}
                >
                  {t('accountMenu.profile')}
                </Link>
                <Link
                  to="/my-fundraisers"
                  className={navActive('/my-fundraisers') ? 'is-active' : undefined}
                  aria-current={navActive('/my-fundraisers') ? 'page' : undefined}
                  onClick={() => setMenuOpen(false)}
                >
                  {t('accountMenu.fundraisers')}
                </Link>
                <Link
                  to="/my-donations"
                  className={navActive('/my-donations') ? 'is-active' : undefined}
                  aria-current={navActive('/my-donations') ? 'page' : undefined}
                  onClick={() => setMenuOpen(false)}
                >
                  {t('accountMenu.impact')}
                </Link>
                <Link
                  to="/messages"
                  className={`gfm-menu-item-with-badge${navActive('/messages') ? ' is-active' : ''}`}
                  aria-current={navActive('/messages') ? 'page' : undefined}
                  onClick={() => setMenuOpen(false)}
                >
                  <span>{t('accountMenu.messages')}</span>
                  {unreadMessages > 0 ? (
                    <span className="gfm-menu-badge" aria-label={`${unreadMessages} unread`}>
                      {unreadMessages > 9 ? '9+' : unreadMessages}
                    </span>
                  ) : null}
                </Link>
                <Link
                  to="/settings"
                  className={navActive('/settings') ? 'is-active' : undefined}
                  aria-current={navActive('/settings') ? 'page' : undefined}
                  onClick={() => setMenuOpen(false)}
                >
                  {t('accountMenu.settings')}
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    signOut();
                    navigate('/');
                  }}
                >
                  {t('nav.signOut')}
                </button>
              </>
            ) : (
              <>
                <Link to="/signin" onClick={() => setMenuOpen(false)}>
                  {t('nav.signIn')}
                </Link>
                <Link to="/signup" onClick={() => setMenuOpen(false)}>
                  {t('nav.signUp')}
                </Link>
              </>
            )}
            <LanguageSwitcher variant="mobile" />
          </div>
        )}
      </header>
      <main className="site-main">
        <PageOutlet />
      </main>
      <footer className="site-footer">
        <div className="container site-footer-inner">
          <p className="site-footer-brand">
            <BrandMark size={22} />
            <strong>
              <BrandName />
            </strong>{' '}
            — {t('footer.rights')}
          </p>
          <nav className="site-footer-links" aria-label={t('footer.links')}>
            <Link to="/about">{t('nav.aboutHuluFund')}</Link>
            <Link to="/how-it-works">{t('nav.howItWorks')}</Link>
            <Link to="/terms">{t('footer.terms')}</Link>
            <Link to="/contact">{t('footer.contact')}</Link>
          </nav>
        </div>
      </footer>
    </>
  );
}
