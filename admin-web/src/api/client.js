const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000';
const TOKEN_KEY = 'hulufund_admin_token';
const REFRESH_KEY = 'hulufund_admin_refresh_token';
export const UNAUTHORIZED_EVENT = 'hulufund-admin:unauthorized';

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function getRefreshToken() {
  return localStorage.getItem(REFRESH_KEY);
}

/** Store a session ({ token, refreshToken }) or clear it with null. */
export function setToken(session) {
  if (!session) {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(REFRESH_KEY);
    return;
  }
  if (session.token) localStorage.setItem(TOKEN_KEY, session.token);
  if (session.refreshToken) localStorage.setItem(REFRESH_KEY, session.refreshToken);
}

let refreshInFlight = null;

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
        setToken(await res.json());
        return true;
      }
      return getRefreshToken() !== presented;
    })
    .catch(() => false)
    .finally(() => {
      refreshInFlight = null;
    });
  return refreshInFlight;
}

export async function api(path, { method = 'GET', body, auth = true } = {}) {
  const send = () => {
    const headers = { 'Content-Type': 'application/json' };
    const token = auth ? getToken() : null;
    if (token) headers.Authorization = `Bearer ${token}`;
    return fetch(`${API_URL}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
  };

  const hadToken = auth && Boolean(getToken());
  let res = await send();
  if (res.status === 401 && hadToken && path !== '/api/admin/signin') {
    if (await refreshSession()) res = await send();
    if (res.status === 401) {
      setToken(null);
      window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
    }
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const fieldErrors = Array.isArray(data.errors)
      ? data.errors.map((e) => e.message || e.msg).filter(Boolean).join(' ')
      : '';
    const err = new Error(data.error || fieldErrors || data.message || 'Request failed');
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

const PRIVATE_UPLOAD_PREFIX = `${API_URL.replace(/\/+$/, '')}/api/uploads/private/`;

/** Resolve API-relative paths. Private uploads get access_token for browser navigation. */
export function mediaUrl(url) {
  if (!url) return '';
  if (url.startsWith('blob:') || url.startsWith('data:')) return url;
  if (!/^(https?:\/\/|\/(?!\/))/i.test(url)) return '';

  let resolved = url;
  if (!/^https?:\/\//i.test(url)) {
    resolved = `${API_URL}${url}`;
  }

  // The staff token may only ever travel to our own API, never to a URL a user supplied.
  if (resolved.startsWith(PRIVATE_UPLOAD_PREFIX)) {
    const token = getToken();
    if (token && !/[?&]access_token=/.test(resolved)) {
      const sep = resolved.includes('?') ? '&' : '?';
      resolved = `${resolved}${sep}access_token=${encodeURIComponent(token)}`;
    }
  }

  return resolved;
}

/** User-supplied link targets: only http(s), so javascript:/data: URLs never reach an href. */
export function safeExternalUrl(url) {
  return typeof url === 'string' && /^https?:\/\//i.test(url.trim()) ? url.trim() : undefined;
}

export function formatMoney(amount, currency = 'ETB') {
  const n = Number(amount || 0);
  try {
    return new Intl.NumberFormat('en-ET', {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    }).format(n);
  } catch {
    return `${n.toLocaleString()} ${currency}`;
  }
}

export function formatDate(value) {
  if (!value) return '—';
  return new Date(value).toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export { API_URL, TOKEN_KEY };
