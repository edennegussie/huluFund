const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const supertest = require('supertest');
const h = require('./helpers');

let request;
let resetRateLimits;

before(async () => {
  request = supertest(await h.setup());
  ({ resetRateLimits } = require('../src/middleware/rateLimit'));
});
after(h.teardown);
beforeEach(() => resetRateLimits());

const auth = (token) => ({ Authorization: `Bearer ${token}` });
const PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6300010000050001' +
    '0d0a2db40000000049454e44ae426082',
  'hex'
);
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');

async function waitForLog(pathOnly) {
  for (let i = 0; i < 50; i += 1) {
    const row = await h.query(
      `SELECT path, query_params FROM api_request_logs
       WHERE route_path = $1 AND query_params ? 'access_token' ORDER BY created_at DESC LIMIT 1`,
      [pathOnly]
    );
    if (row.rows[0]) return row.rows[0];
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error(`no request log for ${pathOnly}`);
}

describe('HTTP hardening', () => {
  it('sends security headers and hides the framework', async () => {
    const res = await request.get('/api').expect(200);
    assert.equal(res.headers['x-content-type-options'], 'nosniff');
    assert.equal(res.headers['x-frame-options'], 'DENY');
    assert.equal(res.headers['referrer-policy'], 'no-referrer');
    assert.equal(res.headers['x-powered-by'], undefined);
  });

  it('health reports database connectivity', async () => {
    const res = await request.get('/health').expect(200);
    assert.equal(res.body.db, 'ok');
  });

  it('replaces malformed request ids', async () => {
    const res = await request.get('/api').set('X-Request-Id', `bad id <script> ${'x'.repeat(200)}`);
    assert.match(res.headers['x-request-id'], /^[0-9a-f-]{36}$/);
    const ok = await request.get('/api').set('X-Request-Id', 'trace-123');
    assert.equal(ok.headers['x-request-id'], 'trace-123');
  });
});

describe('uploads', () => {
  it('rejects files whose bytes are not really images, and deletes them', async () => {
    const member = await h.signUpMember(request);
    const before = fs.readdirSync(h.uploadDir).length;
    const res = await request
      .post('/api/uploads/image')
      .set(auth(member.token))
      .attach('image', Buffer.from('<script>alert(1)</script>'), {
        filename: 'evil.png',
        contentType: 'image/png',
      });
    assert.equal(res.status, 400);
    assert.equal(fs.readdirSync(h.uploadDir).length, before);
  });

  it('serves real images with a sandboxing content policy', async () => {
    const member = await h.signUpMember(request);
    const res = await request
      .post('/api/uploads/image')
      .set(auth(member.token))
      .attach('image', PNG, { filename: 'pixel.png', contentType: 'image/png' })
      .expect(201);

    const file = await request.get(res.body.url).expect(200);
    assert.match(file.headers['content-security-policy'], /sandbox/);
    assert.equal(file.headers['x-content-type-options'], 'nosniff');
  });

  it('keeps private documents owner-only and out of static hosting', async () => {
    const owner = await h.signUpMember(request);
    const stranger = await h.signUpMember(request);
    const staff = await h.createStaff(request, 'manager');

    const uploaded = await request
      .post('/api/uploads/document')
      .set(auth(owner.token))
      .attach('document', PDF, { filename: 'id.pdf', contentType: 'application/pdf' })
      .expect(201);
    const { url, filename } = uploaded.body;

    await request.get(`/uploads/private/${filename}`).expect(404);
    await request.get(url).expect(401);
    await request.get(url).set(auth(stranger.token)).expect(403);
    await request.get(url).set(auth(owner.token)).expect(200);
    await request.get(url).set(auth(staff.token)).expect(200);
    await request.get(`${url}?access_token=${owner.token}`).expect(200);

    const log = await waitForLog(url);
    assert.equal(log.query_params.access_token, '[REDACTED]');
    assert.ok(!log.path.includes(owner.token), 'token must not be stored in the logged URL');
  });

  it('refuses non-PDF, non-image documents', async () => {
    const member = await h.signUpMember(request);
    await request
      .post('/api/uploads/document')
      .set(auth(member.token))
      .attach('document', Buffer.from('MZ\x90\x00 not a pdf'), {
        filename: 'doc.pdf',
        contentType: 'application/pdf',
      })
      .expect(400);
    const leftovers = fs
      .readdirSync(path.join(h.uploadDir, 'private'))
      .filter((f) => f.startsWith(member.user.id));
    assert.deepEqual(leftovers, []);
  });
});

describe('production configuration', () => {
  const KEYS = [
    'NODE_ENV',
    'JWT_SECRET',
    'PAYMENT_WEBHOOK_SECRET',
    'PAYMENT_SERVICE_API_KEY',
    'SEED_DEMO_DATA',
    'CORS_ORIGIN',
    'DATABASE_URL',
  ];
  let saved;
  beforeEach(() => {
    saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
  });
  const restore = () => {
    for (const k of KEYS) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  };

  it('refuses published development secrets and demo seeding', () => {
    const { assertProductionConfig, productionConfigProblems } = require('../src/config/env');
    try {
      Object.assign(process.env, {
        NODE_ENV: 'production',
        JWT_SECRET: 'hulufund_dev_jwt_secret_change_me',
        PAYMENT_WEBHOOK_SECRET: 'dev_webhook_secret',
        PAYMENT_SERVICE_API_KEY: 'short',
        SEED_DEMO_DATA: 'true',
        CORS_ORIGIN: '*',
        DATABASE_URL: 'postgres://hulufund:hulufund_secret@db:5432/hulufund',
      });
      assert.equal(productionConfigProblems().length, 6);
      assert.throws(assertProductionConfig, /Refusing to start in production/);
    } finally {
      restore();
    }
  });

  it('accepts a properly configured production environment', () => {
    const { assertProductionConfig } = require('../src/config/env');
    try {
      Object.assign(process.env, {
        NODE_ENV: 'production',
        JWT_SECRET: 'a'.repeat(48),
        PAYMENT_WEBHOOK_SECRET: 'b'.repeat(32),
        PAYMENT_SERVICE_API_KEY: 'c'.repeat(32),
        CORS_ORIGIN: 'https://hulufund.example,https://admin.hulufund.example',
        DATABASE_URL: 'postgres://app:strong-password@db:5432/hulufund',
      });
      delete process.env.SEED_DEMO_DATA;
      assert.doesNotThrow(assertProductionConfig);
    } finally {
      restore();
    }
  });

  it('seeds demo accounts only outside production unless overridden', () => {
    const { shouldSeedDemoData } = require('../src/config/env');
    const cases = [
      ['development', undefined, true],
      ['production', undefined, false],
      ['production', 'true', true],
      ['development', 'false', false],
    ];
    try {
      for (const [env, flag, expected] of cases) {
        process.env.NODE_ENV = env;
        if (flag === undefined) delete process.env.SEED_DEMO_DATA;
        else process.env.SEED_DEMO_DATA = flag;
        assert.equal(shouldSeedDemoData(), expected, `${env} / ${flag}`);
      }
    } finally {
      restore();
    }
  });
});

describe('image URL rules', () => {
  const { isSafeImageUrl } = require('../src/utils/media');

  it('allow public uploads and https images only', () => {
    for (const ok of ['/uploads/a.jpg', 'https://cdn.example/a.jpg']) {
      assert.equal(isSafeImageUrl(ok), true, ok);
    }
    for (const bad of [
      '/uploads/private/a.pdf',
      '/uploads/../secret',
      '/api/uploads/private/a.pdf',
      'https://evil.example/api/uploads/private/a.pdf',
      'https://user:pass@cdn.example/a.jpg',
      'http://cdn.example/a.jpg',
      'javascript:alert(1)',
      'data:image/png;base64,AAAA',
      '//evil.example/a.jpg',
      `https://cdn.example/${'a'.repeat(2100)}`,
    ]) {
      assert.equal(isSafeImageUrl(bad), false, bad);
    }
  });
});

describe('maintenance', () => {
  it('purges request logs past retention and dead one-time codes', async () => {
    const { runMaintenance } = require('../src/services/maintenance');
    await h.query(
      `INSERT INTO api_request_logs (request_id, method, path, created_at)
       VALUES ('old', 'GET', '/api/old', NOW() - INTERVAL '120 days'),
              ('recent', 'GET', '/api/recent', NOW())`
    );
    await runMaintenance();
    const rows = await h.query(
      `SELECT path FROM api_request_logs WHERE path IN ('/api/old', '/api/recent')`
    );
    assert.deepEqual(rows.rows.map((r) => r.path), ['/api/recent']);
  });
});
