import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import FundraiserCard from './FundraiserCard';

export default function DiscoverSequence({ fundraisers, title, lead }) {
  const { t } = useTranslation();
  const scrollerRef = useRef(null);
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(false);

  const updateScrollState = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    setCanPrev(el.scrollLeft > 4);
    setCanNext(el.scrollLeft < maxScroll - 4);
  }, []);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return undefined;

    updateScrollState();
    el.addEventListener('scroll', updateScrollState, { passive: true });
    window.addEventListener('resize', updateScrollState);

    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateScrollState) : null;
    observer?.observe(el);

    return () => {
      el.removeEventListener('scroll', updateScrollState);
      window.removeEventListener('resize', updateScrollState);
      observer?.disconnect();
    };
  }, [fundraisers, updateScrollState]);

  function scrollByPage(direction) {
    const el = scrollerRef.current;
    if (!el) return;
    const amount = Math.max(el.clientWidth * 0.85, 260);
    el.scrollBy({ left: direction * amount, behavior: 'smooth' });
  }

  if (!fundraisers?.length) return null;

  return (
    <div className="discover-sequence-wrap">
      <header className="landing-section-header landing-section-header--split">
        <div className="landing-section-copy">
          {title ? <h2 className="landing-section-title">{title}</h2> : null}
          {lead ? <p className="landing-section-lead">{lead}</p> : null}
        </div>
        <div className="discover-sequence-controls">
          <button
            type="button"
            className="discover-sequence-btn"
            onClick={() => scrollByPage(-1)}
            disabled={!canPrev}
            aria-label={t('how.prev')}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
              <path d="M15 6l-6 6 6 6" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <button
            type="button"
            className="discover-sequence-btn"
            onClick={() => scrollByPage(1)}
            disabled={!canNext}
            aria-label={t('how.next')}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
              <path d="M9 6l6 6-6 6" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>
      </header>

      <div className="discover-sequence" role="list" ref={scrollerRef}>
        {fundraisers.map((fundraiser) => (
          <div key={fundraiser.id} className="discover-sequence-item" role="listitem">
            <FundraiserCard fundraiser={fundraiser} />
          </div>
        ))}
      </div>
    </div>
  );
}
