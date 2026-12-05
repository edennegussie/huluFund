const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const db = require('../config/db');

const SENSITIVE_KEYS = new Set([
  'password',
  'passwordhash',
  'password_hash',
  'currentpassword',
  'newpassword',
  'confirmpassword',
  'token',
  'accesstoken',
  'access_token',
  'refreshtoken',
  'refresh_token',
  'authorization',
  'code',
  'otp',
  'codehash',
  'code_hash',
  'cvv',
  'cvc',
  'cardnumber',
  'card_number',
  'number',
  'expiry',
  'devcode',
  'iddocumentnumber',
  'id_document_number',
  'accountnumber',
  'account_number',
  'providertoken',
  'provider_token',
  'secret',
  'apikey',
  'api_key',
]);

const MAX_JSON_CHARS = 32_000;

function redactValue(value, depth = 0) {
  if (value == null) return value;
  if (depth > 8) return '[Truncated]';

  if (Array.isArray(value)) {
    return value.slice(0, 50).map((item) => redactValue(item, depth + 1));
  }

  if (typeof value === 'object') {
    if (Buffer.isBuffer(value)) return `[Buffer ${value.length} bytes]`;
    const out = {};
    for (const [key, val] of Object.entries(value)) {
      const normalized = String(key).toLowerCase().replace(/[^a-z0-9_]/g, '');
      if (SENSITIVE_KEYS.has(normalized)) {
        out[key] = '[REDACTED]';
      } else {
        out[key] = redactValue(val, depth + 1);
      }
    }
    return out;
  }

  if (typeof value === 'string' && value.length > 4000) {
    return `${value.slice(0, 4000)}…[truncated ${value.length} chars]`;
  }

  return value;
}

function toJsonb(value) {
  if (value === undefined) return null;
  try {
    const redacted = redactValue(value);
    const encoded = JSON.stringify(redacted);
    if (encoded.length <= MAX_JSON_CHARS) return redacted;
    return {
      _truncated: true,
      preview: encoded.slice(0, MAX_JSON_CHARS),
      originalLength: encoded.length,
    };
  } catch {
    return { _error: 'Could not serialize payload' };
  }
}

function resolveRequester(req) {
  const fromUser = (user) => {
    if (!user?.id) return null;
    const first = user.firstName || user.first_name || '';
    const last = user.lastName || user.last_name || '';
    return {
      id: user.id,
      name: `${first} ${last}`.trim() || user.email || null,
      email: user.email || null,
      role: user.role || null,
    };
  };

  const fromReq = fromUser(req.user);
  if (fromReq) return fromReq;

  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ') || !process.env.JWT_SECRET) {
    return { id: null, name: null, email: null, role: null };
  }

  try {
    return (
      fromUser(jwt.verify(header.slice(7), process.env.JWT_SECRET)) || {
        id: null,
        name: null,
        email: null,
        role: null,
      }
    );
  } catch {
    return { id: null, name: null, email: null, role: null };
  }
}

function clientIp(req) {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  if (Array.isArray(forwarded) && forwarded[0]) {
    return String(forwarded[0]).split(',')[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || null;
}

function extractErrorMessage(statusCode, responsePayload) {
  if (!statusCode || statusCode < 400 || responsePayload == null) return null;
  if (typeof responsePayload === 'string') return responsePayload.slice(0, 500);
  if (typeof responsePayload !== 'object') return String(responsePayload).slice(0, 500);

  const msg =
    responsePayload.error ||
    responsePayload.message ||
    (Array.isArray(responsePayload.errors)
      ? responsePayload.errors
          .map((e) => e?.msg || e?.message || JSON.stringify(e))
          .filter(Boolean)
          .join(' · ')
      : null);

  return msg ? String(msg).slice(0, 500) : null;
}

function captureBody(res, methodName) {
  const original = res[methodName].bind(res);
  res[methodName] = function patched(body) {
    if (res.locals._apiLogResponse === undefined) {
      res.locals._apiLogResponse = body;
    }
    return original(body);
  };
}

function buildRequestBody(req) {
  if (req.file || req.files) {
    const files = Array.isArray(req.files)
      ? req.files
      : req.file
        ? [req.file]
        : Object.values(req.files || {}).flat();
    return {
      _multipart: true,
      fields: req.body || {},
      files: files.map((f) => ({
        fieldname: f.fieldname,
        originalname: f.originalname,
        mimetype: f.mimetype,
        size: f.size,
      })),
    };
  }

  if (req.body && typeof req.body === 'object' && Object.keys(req.body).length) {
    return req.body;
  }

  return null;
}

function requestLogger(req, res, next) {
  if (!req.originalUrl?.startsWith('/api')) {
    return next();
  }

  const startedAt = new Date();
  const startHr = process.hrtime.bigint();
  const suppliedId = req.headers['x-request-id'] || req.headers['x-correlation-id'];
  const requestId =
    typeof suppliedId === 'string' && /^[\w.:-]{1,64}$/.test(suppliedId)
      ? suppliedId
      : crypto.randomUUID();

  res.setHeader('X-Request-Id', requestId);
  captureBody(res, 'json');
  captureBody(res, 'send');

  let logged = false;
  const writeLog = (aborted) => {
    if (logged) return;
    logged = true;

    const durationMs = Number(process.hrtime.bigint() - startHr) / 1e6;
    const requester = resolveRequester(req);
    const pathOnly = (req.originalUrl || req.url || '').split('?')[0];
    const queryParams =
      req.query && Object.keys(req.query).length ? req.query : null;

    const responseBody = res.locals._apiLogResponse;
    let responsePayload = responseBody;
    if (typeof responseBody === 'string') {
      try {
        responsePayload = JSON.parse(responseBody);
      } catch {
        responsePayload = responseBody.length
          ? { raw: responseBody.slice(0, 2000) }
          : null;
      }
    }

    const statusCode = aborted && !res.headersSent ? 499 : res.statusCode;
    const contentLengthHeader = res.getHeader('content-length');
    const responseSizeBytes = contentLengthHeader
      ? Number(contentLengthHeader)
      : responsePayload != null
        ? Buffer.byteLength(JSON.stringify(responsePayload))
        : null;

    db.query(
      `INSERT INTO api_request_logs (
         id, created_at, request_id,
         requester_id, requester_name, requester_email, requester_role,
         method, path, route_path, query_params,
         status_code, duration_ms, aborted,
         ip_address, user_agent, origin, referer, content_type,
         error_message, response_size_bytes,
         request_body, response_body
       ) VALUES (
         gen_random_uuid(), $1, $2,
         $3, $4, $5, $6,
         $7, $8, $9, $10::jsonb,
         $11, $12, $13,
         $14, $15, $16, $17, $18,
         $19, $20,
         $21::jsonb, $22::jsonb
       )`,
      [
        startedAt.toISOString(),
        requestId,
        requester.id,
        requester.name,
        requester.email,
        requester.role,
        req.method,
        (req.originalUrl || req.url || '').replace(/([?&]access_token=)[^&]*/i, '$1[REDACTED]'),
        pathOnly,
        JSON.stringify(toJsonb(queryParams)),
        statusCode,
        Math.round(durationMs * 100) / 100,
        Boolean(aborted),
        clientIp(req),
        req.headers['user-agent'] || null,
        req.headers.origin || null,
        req.headers.referer || req.headers.referrer || null,
        req.headers['content-type'] || null,
        extractErrorMessage(statusCode, responsePayload),
        Number.isFinite(responseSizeBytes) ? responseSizeBytes : null,
        JSON.stringify(toJsonb(buildRequestBody(req))),
        JSON.stringify(toJsonb(responsePayload)),
      ]
    ).catch((err) => {
      console.error('Failed to write api_request_log', err.message);
    });
  };

  res.on('finish', () => writeLog(false));
  res.on('close', () => {
    if (!res.writableEnded) writeLog(true);
  });

  return next();
}

module.exports = { requestLogger };
