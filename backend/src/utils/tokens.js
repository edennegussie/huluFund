const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const db = require('../config/db');

const REFRESH_TOKEN_DAYS = Number(process.env.REFRESH_TOKEN_DAYS) || 30;

function signToken(user) {
  return jwt.sign(
    {
      id: user.id,
      email: user.email,
      role: user.role,
      firstName: user.first_name,
      lastName: user.last_name,
      locale: user.locale,
    },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '15m' }
  );
}

function hashRefreshToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

async function createRefreshToken(userId, req) {
  const token = crypto.randomBytes(48).toString('base64url');
  const result = await db.query(
    `INSERT INTO refresh_tokens (user_id, token_hash, expires_at, user_agent)
     VALUES ($1, $2, NOW() + ($3 || ' days')::interval, $4)
     RETURNING id`,
    [
      userId,
      hashRefreshToken(token),
      String(REFRESH_TOKEN_DAYS),
      String(req?.headers?.['user-agent'] || '').slice(0, 255) || null,
    ]
  );
  return { token, id: result.rows[0].id };
}

/** Access token + refresh token for a freshly authenticated user row. */
async function issueSession(user, req) {
  const refresh = await createRefreshToken(user.id, req);
  return { token: signToken(user), refreshToken: refresh.token };
}

async function revokeAllRefreshTokens(userId) {
  await db.query(
    `UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL`,
    [userId]
  );
}

async function revokeRefreshToken(token) {
  if (!token) return;
  await db.query(
    `UPDATE refresh_tokens SET revoked_at = NOW() WHERE token_hash = $1 AND revoked_at IS NULL`,
    [hashRefreshToken(token)]
  );
}

/**
 * Rotate a refresh token: the presented token is revoked and a new pair issued.
 * Presenting an already-revoked token signals theft — every session of that user is revoked.
 * Returns null when the token is unknown, expired, revoked, or the account is inactive.
 */
async function rotateRefreshToken(token, req) {
  if (!token || typeof token !== 'string') return null;
  const found = await db.query(
    `SELECT rt.id, rt.user_id, rt.expires_at, rt.revoked_at, rt.replaced_by, u.is_active,
            (rt.revoked_at > NOW() - INTERVAL '30 seconds') AS recently_rotated
     FROM refresh_tokens rt
     JOIN users u ON u.id = rt.user_id
     WHERE rt.token_hash = $1`,
    [hashRefreshToken(token)]
  );
  const row = found.rows[0];
  if (!row) return null;
  if (row.revoked_at) {
    // Another tab may have just rotated this token; only treat older reuse as theft.
    if (!(row.replaced_by && row.recently_rotated)) await revokeAllRefreshTokens(row.user_id);
    return null;
  }
  if (new Date(row.expires_at) <= new Date() || !row.is_active) return null;

  const userResult = await db.query('SELECT * FROM users WHERE id = $1', [row.user_id]);
  const user = userResult.rows[0];
  const next = await createRefreshToken(user.id, req);
  const revoked = await db.query(
    `UPDATE refresh_tokens SET revoked_at = NOW(), replaced_by = $2
     WHERE id = $1 AND revoked_at IS NULL
     RETURNING id`,
    [row.id, next.id]
  );
  if (!revoked.rows[0]) {
    // Lost a race with a concurrent rotation of the same token.
    await revokeRefreshToken(next.token);
    return null;
  }
  return { user, token: signToken(user), refreshToken: next.token };
}

function publicUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    urlKey: row.url_key || null,
    ref: row.ref || null,
    email: row.email,
    firstName: row.first_name,
    lastName: row.last_name,
    phone: row.phone,
    avatarUrl: row.avatar_url,
    bio: row.bio || '',
    profileVisibility: row.profile_visibility || 'private',
    countryCode: row.country_code,
    locale: row.locale,
    role: row.role,
    emailVerified: row.email_verified,
    phoneVerified: Boolean(row.phone_verified),
    isVerified: Boolean(row.is_verified),
    hasPassword: Boolean(row.password_hash),
    createdAt: row.created_at,
  };
}

module.exports = {
  signToken,
  issueSession,
  rotateRefreshToken,
  revokeRefreshToken,
  revokeAllRefreshTokens,
  publicUser,
};
