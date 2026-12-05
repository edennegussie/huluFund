import { useEffect, useMemo, useState } from 'react';
import { mediaUrl } from '../api/client';
import { youtubeEmbedUrl } from '../utils/youtube';

function normalizeItems(media, coverImageUrl, fallback) {
  const list = Array.isArray(media) ? media.filter((m) => m?.url) : [];
  if (list.length) {
    return list.map((m, index) => ({
      id: m.id || `${m.type}-${index}`,
      type: m.type === 'youtube' ? 'youtube' : 'image',
      url: m.url,
      caption: m.caption || '',
    }));
  }
  const cover = mediaUrl(coverImageUrl) || fallback;
  return cover
    ? [{ id: 'cover', type: 'image', url: cover, caption: '' }]
    : [];
}

export default function FundraiserMediaGallery({ media, coverImageUrl, alt = '' }) {
  const fallback =
    'https://images.pexels.com/photos/39539369/pexels-photo-39539369.jpeg?auto=compress&cs=tinysrgb&w=1400';
  const items = useMemo(
    () => normalizeItems(media, coverImageUrl, fallback),
    [media, coverImageUrl]
  );
  const [index, setIndex] = useState(0);

  useEffect(() => {
    setIndex(0);
  }, [items.length, coverImageUrl]);

  if (!items.length) return null;

  const safeIndex = ((index % items.length) + items.length) % items.length;
  const current = items[safeIndex];
  const hasMany = items.length > 1;
  const embed = current.type === 'youtube' ? youtubeEmbedUrl(current.url) : null;
  const imageSrc =
    current.type === 'image' ? mediaUrl(current.url) || current.url : null;

  function go(delta) {
    setIndex((i) => (i + delta + items.length) % items.length);
  }

  return (
    <div className={`fundraiser-media${hasMany ? ' has-many' : ''}`}>
      <div className="fundraiser-media-stage">
        {current.type === 'youtube' && embed ? (
          <iframe
            key={embed}
            className="fundraiser-media-frame"
            src={embed}
            title={current.caption || alt || 'Fundraiser video'}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
            loading="lazy"
            referrerPolicy="strict-origin-when-cross-origin"
          />
        ) : (
          <img className="fundraiser-media-image" src={imageSrc} alt={alt} />
        )}
      </div>

      {hasMany ? (
        <div className="fundraiser-media-controls">
          <div className="fundraiser-media-dots" role="tablist" aria-label="Media">
            {items.map((item, i) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={i === safeIndex}
                className={`fundraiser-media-dot${i === safeIndex ? ' active' : ''}`}
                onClick={() => setIndex(i)}
                aria-label={`Show media ${i + 1}`}
              />
            ))}
          </div>
          <div className="fundraiser-media-arrows">
            <button
              type="button"
              className="fundraiser-media-arrow"
              onClick={() => go(-1)}
              aria-label="Previous media"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
                <path d="M15 6l-6 6 6 6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            <button
              type="button"
              className="fundraiser-media-arrow"
              onClick={() => go(1)}
              aria-label="Next media"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
                <path d="M9 6l6 6-6 6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
