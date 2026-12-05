function extractYouTubeId(input) {
  if (!input || typeof input !== 'string') return null;
  const value = input.trim();
  if (!value) return null;
  if (/^[a-zA-Z0-9_-]{11}$/.test(value)) return value;

  try {
    const url = new URL(value.startsWith('http') ? value : `https://${value}`);
    const host = url.hostname.replace(/^www\./, '');
    if (host === 'youtu.be') {
      const id = url.pathname.split('/').filter(Boolean)[0];
      return id && /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }
    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com') {
      if (url.pathname === '/watch') {
        const id = url.searchParams.get('v');
        return id && /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
      }
      const parts = url.pathname.split('/').filter(Boolean);
      if (['embed', 'shorts', 'live', 'v'].includes(parts[0]) && parts[1]) {
        return /^[a-zA-Z0-9_-]{11}$/.test(parts[1]) ? parts[1] : null;
      }
    }
  } catch {
    return null;
  }
  return null;
}

const PUBLIC_UPLOAD_PATH = /^\/uploads\/[\w.-]+$/;

/**
 * Images are rendered by both web apps (and opened by staff), so only our own public
 * uploads or plain https URLs are accepted — never javascript:/data: or private paths.
 */
function isSafeImageUrl(input) {
  if (typeof input !== 'string') return false;
  const value = input.trim();
  if (!value || value.length > 2000) return false;
  if (PUBLIC_UPLOAD_PATH.test(value)) return true;
  let url;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' || url.username || url.password) return false;
  return !/\/uploads\/private\//i.test(url.pathname);
}

function normalizeMediaItems(items = [], coverImageUrl) {
  const normalized = [];
  const seen = new Set();

  function push(type, url, caption = null) {
    if (!url || seen.has(`${type}:${url}`)) return;
    seen.add(`${type}:${url}`);
    normalized.push({ type, url, caption });
  }

  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    const rawUrl = String(item.url || item.mediaUrl || '').trim();
    if (!rawUrl) continue;
    const typeHint = String(item.type || item.mediaType || '').toLowerCase();
    const yt = extractYouTubeId(rawUrl);
    if (typeHint === 'youtube' || yt) {
      if (!yt) continue;
      push('youtube', `https://www.youtube.com/watch?v=${yt}`, item.caption || null);
    } else if (isSafeImageUrl(rawUrl)) {
      push('image', rawUrl, item.caption || null);
    }
  }

  if (coverImageUrl) {
    const cover = String(coverImageUrl).trim();
    if (cover && isSafeImageUrl(cover) && !seen.has(`image:${cover}`)) {
      normalized.unshift({ type: 'image', url: cover, caption: null });
      seen.add(`image:${cover}`);
    }
  }

  return normalized;
}

module.exports = { extractYouTubeId, isSafeImageUrl, normalizeMediaItems };
