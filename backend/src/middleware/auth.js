const jwt = require('jsonwebtoken');
const db = require('../config/db');

async function loadActiveUser(decoded) {
  if (!decoded?.id) return null;
  const result = await db.query(
    `SELECT id, email, role, first_name, last_name, locale, is_active
     FROM users WHERE id = $1`,
    [decoded.id]
  );
  const row = result.rows[0];
  if (!row || !row.is_active) return null;
  return {
    id: row.id,
    email: row.email,
    role: row.role,
    firstName: row.first_name,
    lastName: row.last_name,
    locale: row.locale,
  };
}

function extractAccessToken(req, { allowQuery = false } = {}) {
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) return header.slice(7);
  if (allowQuery && req.query?.access_token) return String(req.query.access_token);
  return null;
}

function authenticateRequest(req, res, next, { allowQuery = false } = {}) {
  const token = extractAccessToken(req, { allowQuery });
  if (!token) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    loadActiveUser(decoded)
      .then((user) => {
        if (!user) {
          return res.status(401).json({ error: 'Account is deactivated or not found' });
        }
        req.user = user;
        return next();
      })
      .catch(() => res.status(401).json({ error: 'Invalid or expired token' }));
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

function authRequired(req, res, next) {
  return authenticateRequest(req, res, next, { allowQuery: false });
}

/** For private file GETs opened via <a>/<img> (no Authorization header). */
function authRequiredAllowQuery(req, res, next) {
  return authenticateRequest(req, res, next, { allowQuery: true });
}

function optionalAuth(req, _res, next) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    return next();
  }
  try {
    const decoded = jwt.verify(header.slice(7), process.env.JWT_SECRET);
    loadActiveUser(decoded)
      .then((user) => {
        req.user = user;
        next();
      })
      .catch(() => {
        req.user = null;
        next();
      });
  } catch {
    req.user = null;
    next();
  }
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Insufficient permissions' });
    }
    return next();
  };
}

module.exports = { authRequired, authRequiredAllowQuery, optionalAuth, requireRole };
