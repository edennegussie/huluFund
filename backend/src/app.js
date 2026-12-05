require('./utils/asyncErrors');
const express = require('express');
const cors = require('cors');
const multer = require('multer');

const authRoutes = require('./routes/auth');
const kycRoutes = require('./routes/kyc');
const fundraiserRoutes = require('./routes/fundraisers');
const donationRoutes = require('./routes/donations');
const uploadRoutes = require('./routes/uploads');
const contactRoutes = require('./routes/contact');
const messageRoutes = require('./routes/messages');
const receivingAccountsRoutes = require('./routes/receivingAccounts');
const adminRoutes = require('./routes/admin');
const { requestLogger } = require('./middleware/requestLogger');
const { securityHeaders, uploadHeaders } = require('./middleware/securityHeaders');
const { uploadDir } = require('./middleware/upload');
const db = require('./config/db');
const { SHORT_CODE_PATTERN, webAppBase } = require('./utils/shortLinks');

function corsOrigin() {
  const raw = process.env.CORS_ORIGIN || '*';
  if (raw === '*') return true;
  const list = raw.split(',').map((s) => s.trim()).filter(Boolean);
  if (list.length <= 1) return list[0] || true;
  return (origin, cb) => {
    if (!origin || list.includes(origin)) return cb(null, true);
    return cb(null, false);
  };
}

/** Postgres error codes that are caused by bad client input, not server faults. */
const PG_CLIENT_ERRORS = {
  '22P02': [400, 'Invalid identifier or value'],
  '22001': [400, 'A value is too long'],
  '22003': [400, 'A number is out of range'],
  '22007': [400, 'Invalid date'],
  '22008': [400, 'Invalid date'],
  '23502': [400, 'A required field is missing'],
  '23503': [400, 'A related record does not exist'],
  '23505': [409, 'This record already exists'],
  '23514': [400, 'A value is not allowed'],
};

function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(securityHeaders);
  app.use(
    cors({
      origin: corsOrigin(),
      credentials: true,
    })
  );
  app.use(express.json({ limit: '2mb' }));
  app.use(requestLogger);
  // Public media only — never expose /uploads/private via static hosting
  app.use('/uploads', (req, res, next) => {
    if (req.path === '/private' || req.path.startsWith('/private/')) {
      return res.status(404).end();
    }
    return next();
  });
  app.use('/uploads', uploadHeaders, express.static(uploadDir));

  app.get('/health', async (_req, res) => {
    try {
      await db.query('SELECT 1');
      return res.json({ status: 'ok', service: 'hulufund-api', db: 'ok' });
    } catch {
      return res.status(503).json({ status: 'degraded', service: 'hulufund-api', db: 'unreachable' });
    }
  });

  app.get('/api', (_req, res) => {
    res.json({
      name: 'huluFund API',
      version: '1.0.0',
      locales: ['en', 'am', 'om'],
    });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/kyc', kycRoutes);
  app.use('/api/fundraisers', fundraiserRoutes);
  app.use('/api/campaigns', fundraiserRoutes);
  app.use('/api/donations', donationRoutes);
  app.use('/api/uploads', uploadRoutes);
  app.use('/api/contact', contactRoutes);
  app.use('/api/messages', messageRoutes);
  app.use('/api/me/receiving-accounts', receivingAccountsRoutes);
  app.use('/api/admin', adminRoutes);

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  // Short share links: https://hulufund.me/<code> → the fundraiser page on the web app.
  app.get('/:code', async (req, res) => {
    const code = String(req.params.code || '').toLowerCase();
    if (!SHORT_CODE_PATTERN.test(code)) return res.status(404).json({ error: 'Not found' });
    const result = await db.query(
      `SELECT slug FROM campaigns
       WHERE short_code = $1 AND deleted_at IS NULL
         AND status IN ('active', 'paused', 'completed', 'closed')`,
      [code]
    );
    const slug = result.rows[0]?.slug;
    res.set('Cache-Control', 'no-store');
    return res.redirect(302, slug ? `${webAppBase()}/fundraisers/${slug}` : `${webAppBase()}/`);
  });

  app.use((err, _req, res, _next) => {
    if (res.headersSent) return undefined;
    if (err instanceof multer.MulterError) {
      const status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
      return res.status(status).json({ error: err.message });
    }
    if (
      err?.message === 'Only image uploads are allowed' ||
      err?.message === 'Only image or PDF files are allowed'
    ) {
      return res.status(400).json({ error: err.message });
    }
    if (err?.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'Malformed JSON body' });
    }
    if (err?.type === 'entity.too.large') {
      return res.status(413).json({ error: 'Request body is too large' });
    }
    const pg = err?.code && PG_CLIENT_ERRORS[err.code];
    if (pg) {
      return res.status(pg[0]).json({ error: pg[1] });
    }
    console.error(err);
    return res.status(500).json({ error: 'Internal server error' });
  });

  return app;
}

module.exports = { createApp };
