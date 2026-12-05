/**
 * Integration test harness.
 *
 * Every test file gets its own throwaway database on TEST_DATABASE_ADMIN_URL (never the dev or
 * production database), built from db/init plus the boot migrations, and its own in-process
 * sandbox payment service.
 */
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Client } = require('pg');

const ADMIN_URL =
  process.env.TEST_DATABASE_ADMIN_URL || 'postgres://test:test@127.0.0.1:5440/postgres';
const INIT_DIR = path.join(__dirname, '..', '..', 'db', 'init');

const dbName = `hulufund_test_${process.pid}_${crypto.randomBytes(3).toString('hex')}`;
const dbUrl = new URL(ADMIN_URL);
dbUrl.pathname = `/${dbName}`;

const uploadDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hulufund-test-uploads-'));

Object.assign(process.env, {
  NODE_ENV: 'test',
  DATABASE_URL: dbUrl.toString(),
  JWT_SECRET: 'test_jwt_secret_that_is_long_enough_for_hs256',
  PAYMENT_WEBHOOK_SECRET: 'test_webhook_secret_value_123456',
  PAYMENT_SERVICE_API_KEY: 'test_payment_service_key_123456',
  SEED_DEMO_DATA: 'false',
  UPLOAD_DIR: uploadDir,
  PAYMENT_SERVICE_TIMEOUT_MS: '5000',
});

let paymentServer;
let db;

async function adminQuery(sql) {
  const client = new Client({ connectionString: ADMIN_URL });
  await client.connect();
  try {
    await client.query(sql);
  } finally {
    await client.end();
  }
}

/** Creates the database, starts the payment sandbox, and returns a ready Express app. */
async function setup() {
  await adminQuery(`CREATE DATABASE ${dbName}`);
  const init = new Client({ connectionString: process.env.DATABASE_URL });
  await init.connect();
  try {
    for (const file of fs.readdirSync(INIT_DIR).filter((f) => f.endsWith('.sql')).sort()) {
      await init.query(fs.readFileSync(path.join(INIT_DIR, file), 'utf8'));
    }
  } finally {
    await init.end();
  }

  const { app: paymentApp } = require('../../payment-service/src/index');
  paymentServer = await new Promise((resolve) => {
    const server = paymentApp.listen(0, '127.0.0.1', () => resolve(server));
  });
  process.env.PAYMENT_SERVICE_URL = `http://127.0.0.1:${paymentServer.address().port}`;

  db = require('../src/config/db');
  const { runMigrations } = require('../src/bootstrap');
  await runMigrations();

  const { createApp } = require('../src/app');
  return createApp();
}

async function teardown() {
  if (paymentServer) await new Promise((resolve) => paymentServer.close(resolve));
  if (db) await db.pool.end();
  await adminQuery(`DROP DATABASE IF EXISTS ${dbName} WITH (FORCE)`);
  fs.rmSync(uploadDir, { recursive: true, force: true });
}

function query(text, params) {
  return db.query(text, params);
}

let userCounter = 0;

/** Registers a public member through the API and returns its session. */
async function signUpMember(request, overrides = {}) {
  userCounter += 1;
  const body = {
    email: `member${userCounter}.${crypto.randomBytes(3).toString('hex')}@example.test`,
    password: 'Sup3r-secret-pass',
    firstName: 'Test',
    lastName: `Member${userCounter}`,
    ...overrides,
  };
  const res = await request.post('/api/auth/signup').send(body).expect(201);
  return { ...res.body, email: body.email, password: body.password };
}

/** Inserts a staff account directly (staff cannot self-register) and signs it in. */
async function createStaff(request, role = 'super_admin') {
  const bcrypt = require('bcryptjs');
  userCounter += 1;
  const email = `staff${userCounter}.${crypto.randomBytes(3).toString('hex')}@example.test`;
  const password = 'Staff-secret-pass1';
  await query(
    `INSERT INTO users (email, password_hash, first_name, last_name, role, email_verified)
     VALUES ($1, $2, 'Staff', 'Member', $3, TRUE)`,
    [email, await bcrypt.hash(password, 4), role]
  );
  const res = await request.post('/api/admin/signin').send({ email, password }).expect(200);
  return { ...res.body, email, password };
}

const STORY =
  'This is a test fundraiser story that is comfortably longer than the fifty character minimum.';

async function createFundraiser(request, token, overrides = {}) {
  const res = await request
    .post('/api/fundraisers')
    .set('Authorization', `Bearer ${token}`)
    .send({
      title: 'Help with medical bills',
      story: STORY,
      goalAmount: 1000,
      publish: true,
      receivingAccounts: [{ platform: 'telebirr', accountNumber: '0911223344' }],
      ...overrides,
    });
  return res;
}

module.exports = {
  setup,
  teardown,
  query,
  signUpMember,
  createStaff,
  createFundraiser,
  STORY,
  uploadDir,
};
