import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

function usePageSize() {
  const [pageSize, setPageSize] = useState(3);

  useEffect(() => {
    const mqMobile = window.matchMedia('(max-width: 640px)');
    const mqTablet = window.matchMedia('(max-width: 960px)');

    function update() {
      if (mqMobile.matches) setPageSize(1);
      else if (mqTablet.matches) setPageSize(2);
      else setPageSize(3);
    }

    update();
    mqMobile.addEventListener('change', update);
    mqTablet.addEventListener('change', update);
    return () => {
      mqMobile.removeEventListener('change', update);
      mqTablet.removeEventListener('change', update);
    };
  }, []);

  return pageSize;
}

export default function SuccessStoriesSequence({ title, lead, stories }) {
  const { t } = useTranslation();
  const pageSize = usePageSize();
  const [page, setPage] = useState(0);

  const totalPages = Math.max(1, Math.ceil((stories?.length || 0) / pageSize));

  useEffect(() => {
    setPage((current) => Math.min(current, totalPages - 1));
  }, [totalPages]);

  const visibleStories = useMemo(() => {
    if (!stories?.length) return [];
    const start = page * pageSize;
    return stories.slice(start, start + pageSize);
  }, [stories, page, pageSize]);

  if (!stories?.length) return null;

  const canPrev = page > 0;
  const canNext = page < totalPages - 1;

  return (
    <div className="discover-sequence-wrap">
      <header className="landing-section-header landing-section-header--split">
        <div className="landing-section-copy">
          {title ? <h2 className="landing-section-title">{title}</h2> : null}
          {lead ? <p className="landing-section-lead">{lead}</p> : null}
        </div>
        {totalPages > 1 ? (
          <div className="discover-sequence-controls">
            <button
              type="button"
              className="discover-sequence-btn"
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              disabled={!canPrev}
              aria-label={t('successStories.prev')}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
                <path d="M15 6l-6 6 6 6" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            <button
              type="button"
              className="discover-sequence-btn"
              onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
              disabled={!canNext}
              aria-label={t('successStories.next')}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
                <path d="M9 6l6 6-6 6" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          </div>
        ) : null}
      </header>

      <div className="success-stories-sequence" role="list">
        {visibleStories.map((story) => (
          <article key={story.id} className="success-story-card landing-card" role="listitem">
            <div className="success-story-media">
              <img src={story.img} alt="" loading="lazy" decoding="async" />
            </div>
            <div className="success-story-body">
              <p className="success-story-quote">{story.quote}</p>
              <p className="success-story-meta">
                <strong>{story.name}</strong>
                <span>{story.result}</span>
              </p>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
