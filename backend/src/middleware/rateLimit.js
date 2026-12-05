/**
 * Fixed-window rate limiter kept in process memory. Each API instance counts on its own,
 * so with N replicas the effective limit is N× — move the store to Redis before scaling out.
 */
const limiters = new Set();

function rateLimit({ name, windowMs, max, key = (req) => req.ip, message }) {
  const hits = new Map();
  limiters.add(hits);

  const sweep = setInterval(() => {
    const now = Date.now();
    for (const [k, entry] of hits) if (entry.resetAt <= now) hits.delete(k);
  }, Math.max(windowMs, 60_000));
  sweep.unref();

  return (req, res, next) => {
    const keyPart = key(req);
    if (keyPart == null || keyPart === '') return next();
    const id = `${name}:${keyPart}`;
    const now = Date.now();
    let entry = hits.get(id);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(id, entry);
    }
    entry.count += 1;
    if (entry.count > max) {
      res.setHeader('Retry-After', String(Math.ceil((entry.resetAt - now) / 1000)));
      return res.status(429).json({
        error: message || 'Too many requests. Please wait a moment and try again.',
      });
    }
    return next();
  };
}

/** Lower-cased identifier from the request body (email / phone / destination). */
function bodyField(field) {
  return (req) => {
    const value = req.body?.[field];
    return typeof value === 'string' ? value.trim().toLowerCase().slice(0, 255) : null;
  };
}

function resetRateLimits() {
  for (const hits of limiters) hits.clear();
}

const MINUTE = 60_000;
const TOO_MANY_SIGNINS = 'Too many sign-in attempts. Please wait 15 minutes and try again.';

const limits = {
  signinPerIp: rateLimit({ name: 'signin-ip', windowMs: 15 * MINUTE, max: 50, message: TOO_MANY_SIGNINS }),
  signinPerLogin: rateLimit({
    name: 'signin-login',
    windowMs: 15 * MINUTE,
    max: 10,
    key: bodyField('email'),
    message: TOO_MANY_SIGNINS,
  }),
  signup: rateLimit({ name: 'signup', windowMs: 60 * MINUTE, max: 20 }),
  refresh: rateLimit({ name: 'refresh', windowMs: 15 * MINUTE, max: 120 }),
  otpRequestPerIp: rateLimit({ name: 'otp-req-ip', windowMs: 60 * MINUTE, max: 20 }),
  otpRequestPerDestination: rateLimit({
    name: 'otp-req-dest',
    windowMs: 15 * MINUTE,
    max: 5,
    key: bodyField('destination'),
    message: 'Too many codes requested. Please wait 15 minutes before requesting another.',
  }),
  otpVerifyPerIp: rateLimit({ name: 'otp-verify-ip', windowMs: 15 * MINUTE, max: 30 }),
  otpVerifyPerDestination: rateLimit({
    name: 'otp-verify-dest',
    windowMs: 60 * MINUTE,
    max: 15,
    key: bodyField('destination'),
    message: 'Too many attempts. Please wait an hour or contact support.',
  }),
  contact: rateLimit({ name: 'contact', windowMs: 60 * MINUTE, max: 10 }),
  comment: rateLimit({ name: 'comment', windowMs: 10 * MINUTE, max: 20 }),
  donation: rateLimit({ name: 'donation', windowMs: 10 * MINUTE, max: 20 }),
  report: rateLimit({ name: 'report', windowMs: 60 * MINUTE, max: 30 }),
  directMessage: rateLimit({
    name: 'dm',
    windowMs: 10 * MINUTE,
    max: 60,
    key: (req) => req.user?.id || req.ip,
  }),
  upload: rateLimit({
    name: 'upload',
    windowMs: 60 * MINUTE,
    max: 100,
    key: (req) => req.user?.id || req.ip,
  }),
};

module.exports = { rateLimit, resetRateLimits, limits };
