/** Baseline hardening headers for every API response (JSON API, not an HTML app). */
function securityHeaders(_req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  if (process.env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  return next();
}

/**
 * Public uploads are embedded by the web apps on other origins, so they must be
 * cross-origin readable, but never rendered as active content.
 */
function uploadHeaders(_req, res, next) {
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  return next();
}

module.exports = { securityHeaders, uploadHeaders };
