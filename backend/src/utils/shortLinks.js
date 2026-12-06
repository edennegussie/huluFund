const db = require('../config/db');

const SHORT_CODE_PATTERN = /^[0-9a-f]{9}$/;

function trimSlash(value) {
  return String(value || '').replace(/\/+$/, '');
}

/** Public web app the short links redirect to. */
function webAppBase() {
  return trimSlash(process.env.WEB_APP_URL || 'http://localhost:5173');
}

/**
 * Public base for short links, e.g. https://hulufund.me. Defaults to the web app,
 * which resolves `/<code>` itself; the API also answers `/<code>` for older links.
 */
function shortLinkBase() {
  return trimSlash(process.env.SHORT_LINK_BASE || webAppBase());
}

function shortUrlFor(code) {
  return code ? `${shortLinkBase()}/${code}` : null;
}

/**
 * Long web-app path behind a short code, counting the click. Links to fundraisers only
 * resolve while the fundraiser is publicly visible; otherwise null.
 */
async function resolveShortLink(code) {
  const normalized = String(code || '').toLowerCase();
  if (!SHORT_CODE_PATTERN.test(normalized)) return null;
  const result = await db.query(
    `UPDATE short_links sl
     SET click_count = sl.click_count + 1, last_clicked_at = NOW()
     WHERE sl.code = $1
       AND (
         sl.campaign_id IS NULL
         OR EXISTS (
           SELECT 1 FROM campaigns c
           WHERE c.id = sl.campaign_id AND c.deleted_at IS NULL
             AND c.status IN ('active', 'paused', 'completed', 'closed')
         )
       )
     RETURNING sl.target_path`,
    [normalized]
  );
  return result.rows[0]?.target_path || null;
}

module.exports = {
  SHORT_CODE_PATTERN,
  shortLinkBase,
  webAppBase,
  shortUrlFor,
  resolveShortLink,
};
