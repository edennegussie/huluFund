const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000';
const TOKEN_KEY = 'hulufund_token';
const REFRESH_KEY = 'hulufund_refresh_token';

function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function storeSession({ token, refreshToken }) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  if (refreshToken) localStorage.setItem(REFRESH_KEY, refreshToken);
}

export function clearSession() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(REFRESH_KEY);
}

export function getRefreshToken() {
  return localStorage.getItem(REFRESH_KEY);
}

/** Fired when the session can no longer be renewed (expired refresh token / deactivated account). */
export const UNAUTHORIZED_EVENT = 'hulufund:unauthorized';

export function apiErrorMessage(data, fallback = 'Request failed') {
  if (data?.error) return data.error;
  if (Array.isArray(data?.errors) && data.errors.length) {
    return data.errors.map((e) => e.message || e.msg).filter(Boolean).join(' · ') || fallback;
  }
  return data?.message || fallback;
}

let refreshInFlight = null;

/** Exchange the refresh token for a new pair. Concurrent callers share one request. */
function refreshSession() {
  if (refreshInFlight) return refreshInFlight;
  const presented = getRefreshToken();
  if (!presented) return Promise.resolve(false);

  refreshInFlight = fetch(`${API_URL}/api/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken: presented }),
  })
    .then(async (res) => {
      if (res.ok) {
        storeSession(await res.json());
        return true;
      }
      // Another tab may have rotated the token meanwhile — its new token is already stored.
      return getRefreshToken() !== presented;
    })
    .catch(() => false)
    .finally(() => {
      refreshInFlight = null;
    });
  return refreshInFlight;
}

const NO_REFRESH_PATHS = ['/api/auth/signin', '/api/auth/signup', '/api/auth/otp', '/api/auth/refresh'];

/** fetch with the access token; on 401 renews the session once and retries. */
async function authedFetch(path, init = {}) {
  const send = () => {
    const token = getToken();
    const headers = { ...(init.headers || {}) };
    if (token) headers.Authorization = `Bearer ${token}`;
    return fetch(`${API_URL}${path}`, { ...init, headers });
  };

  const hadToken = Boolean(getToken());
  let res = await send();
  if (res.status === 401 && hadToken && !NO_REFRESH_PATHS.some((p) => path.startsWith(p))) {
    if (await refreshSession()) {
      res = await send();
    }
    if (res.status === 401) {
      clearSession();
      window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
    }
  }
  return res;
}

export async function api(path, { method = 'GET', body } = {}) {
  const res = await authedFetch(path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(apiErrorMessage(data));
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

async function uploadFile(path, field, file, fallback) {
  if (!getToken()) throw new Error('Authentication required');
  const form = new FormData();
  form.append(field, file);
  const res = await authedFetch(path, { method: 'POST', body: form });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(apiErrorMessage(data, fallback));
  }
  return data;
}

export function uploadImage(file) {
  return uploadFile('/api/uploads/image', 'image', file, 'Image upload failed');
}

export function uploadDocument(file) {
  return uploadFile('/api/uploads/document', 'document', file, 'Document upload failed');
}

const PRIVATE_UPLOAD_PREFIX = `${API_URL.replace(/\/+$/, '')}/api/uploads/private/`;

/** Resolve API-relative upload paths. Private docs include access_token for <a>/<img>. */
export function mediaUrl(url) {
  if (!url) return '';
  if (url.startsWith('blob:') || url.startsWith('data:')) return url;
  if (!/^(https?:\/\/|\/(?!\/))/i.test(url)) return '';

  let resolved = url;
  if (!/^https?:\/\//i.test(url)) {
    resolved = `${API_URL}${url}`;
  }

  // The session token may only ever travel to our own API, never to a URL a user supplied.
  if (resolved.startsWith(PRIVATE_UPLOAD_PREFIX)) {
    const token = getToken();
    if (token && !/[?&]access_token=/.test(resolved)) {
      const sep = resolved.includes('?') ? '&' : '?';
      resolved = `${resolved}${sep}access_token=${encodeURIComponent(token)}`;
    }
  }

  return resolved;
}

export { API_URL };
