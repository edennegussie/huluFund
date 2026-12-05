import { useEffect, useLayoutEffect, useRef } from 'react';
import { Outlet, useLocation } from 'react-router-dom';

/**
 * Keeps header/footer mounted while route content swaps, scrolls to top
 * without a hard refresh feel, and eases the incoming page in.
 */
export default function PageOutlet() {
  const location = useLocation();
  const prevPathRef = useRef(location.pathname);

  useLayoutEffect(() => {
    if (prevPathRef.current === location.pathname) return;
    prevPathRef.current = location.pathname;
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, [location.pathname]);

  useEffect(() => {
    document.documentElement.dataset.route = location.pathname;
  }, [location.pathname]);

  return (
    <div className="page-outlet" key={location.pathname}>
      <Outlet />
    </div>
  );
}
