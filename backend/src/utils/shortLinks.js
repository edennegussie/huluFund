const SHORT_CODE_PATTERN = /^[0-9a-f]{9}$/;

function trimSlash(value) {
  return String(value || '').replace(/\/+$/, '');
}

/** Public base for short links, e.g. https://hulufund.me (served by this API). */
function shortLinkBase() {
  return trimSlash(process.env.SHORT_LINK_BASE || `http://localhost:${process.env.PORT || 4000}`);
}

/** Public web app the short links redirect to. */
function webAppBase() {
  return trimSlash(process.env.WEB_APP_URL || 'http://localhost:5173');
}

function shortUrlFor(code) {
  return code ? `${shortLinkBase()}/${code}` : null;
}

module.exports = { SHORT_CODE_PATTERN, shortLinkBase, webAppBase, shortUrlFor };
