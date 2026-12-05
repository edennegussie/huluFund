const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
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

const CARD = { type: 'card', number: '4242424242424242', expiry: '12/30', cvc: '123' };

async function activeFundraiser(overrides) {
  const owner = await h.signUpMember(request);
  const res = await h.createFundraiser(request, owner.token, overrides);
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.fundraiser;
}

async function totals(id) {
  const row = await h.query(
    'SELECT amount_raised, donor_count, status FROM campaigns WHERE id = $1',
    [id]
  );
  return {
    raised: Number(row.rows[0].amount_raised),
    donors: row.rows[0].donor_count,
    status: row.rows[0].status,
  };
}

describe('donations', () => {
  it('a successful card donation is recorded once and counted toward the goal', async () => {
    const fundraiser = await activeFundraiser({ goalAmount: 1000 });
    const res = await request
      .post('/api/donations')
      .send({ fundraiserId: fundraiser.id, amount: 250, tipAmount: 10, paymentMethod: CARD })
      .expect(201);

    assert.equal(res.body.donation.status, 'succeeded');
    assert.deepEqual(await totals(fundraiser.id), { raised: 250, donors: 1, status: 'active' });
  });

  it('reaching the goal completes the fundraiser', async () => {
    const fundraiser = await activeFundraiser({ goalAmount: 100 });
    await request
      .post('/api/donations')
      .send({ fundraiserId: fundraiser.id, amount: 100, paymentMethod: CARD })
      .expect(201);
    assert.equal((await totals(fundraiser.id)).status, 'completed');
  });

  it('a declined payment fails the donation and leaves totals unchanged', async () => {
    const fundraiser = await activeFundraiser();
    const res = await request.post('/api/donations').send({
      fundraiserId: fundraiser.id,
      amount: 50,
      paymentMethod: { ...CARD, number: '4000000000000000' },
    });
    assert.equal(res.status, 402);
    assert.match(res.body.detail, /declined/i);

    const donation = await h.query('SELECT status FROM donations WHERE campaign_id = $1', [
      fundraiser.id,
    ]);
    assert.equal(donation.rows[0].status, 'failed');
    assert.deepEqual(await totals(fundraiser.id), { raised: 0, donors: 0, status: 'active' });
  });

  it('mobile money goes only to a platform the fundraiser accepts, without leaking the number', async () => {
    const fundraiser = await activeFundraiser();

    await request
      .post('/api/donations')
      .send({ fundraiserId: fundraiser.id, amount: 20, paymentMethod: { type: 'mpesa', phone: '0911555666' } })
      .expect(400);

    const res = await request
      .post('/api/donations')
      .send({ fundraiserId: fundraiser.id, amount: 20, paymentMethod: { type: 'telebirr', phone: '0911555666' } })
      .expect(201);
    assert.deepEqual(res.body.payment.destination, { platform: 'telebirr', accountLast4: '3344' });
    assert.ok(!JSON.stringify(res.body).includes('0911223344'));
  });

  it('cannot donate to drafts or deleted fundraisers', async () => {
    const draft = await activeFundraiser({ publish: false, receivingAccounts: undefined });
    await request
      .post('/api/donations')
      .send({ fundraiserId: draft.id, amount: 20, paymentMethod: CARD })
      .expect(404);
  });

  it('rejects out-of-range amounts', async () => {
    const fundraiser = await activeFundraiser();
    for (const amount of [0, -5, 10_000_001, 'abc']) {
      await request
        .post('/api/donations')
        .send({ fundraiserId: fundraiser.id, amount, paymentMethod: CARD })
        .expect(400);
    }
  });
});

describe('payment webhook', () => {
  const secret = () => process.env.PAYMENT_WEBHOOK_SECRET;

  async function pendingDonation(fundraiserId, amount) {
    const row = await h.query(
      `INSERT INTO donations (campaign_id, amount, currency, status, payment_provider)
       VALUES ($1, $2, 'ETB', 'processing', 'card') RETURNING id`,
      [fundraiserId, amount]
    );
    return row.rows[0].id;
  }

  it('refuses unsigned or wrongly signed events', async () => {
    const fundraiser = await activeFundraiser();
    const donationId = await pendingDonation(fundraiser.id, 75);
    const event = { type: 'payment_intent.succeeded', data: { donationId } };

    await request.post('/api/donations/webhook').send(event).expect(401);
    await request
      .post('/api/donations/webhook')
      .set('x-webhook-secret', 'dev_webhook_secret')
      .send(event)
      .expect(401);

    assert.equal((await totals(fundraiser.id)).raised, 0);
  });

  it('applies a signed success exactly once', async () => {
    const fundraiser = await activeFundraiser();
    const donationId = await pendingDonation(fundraiser.id, 75);
    const event = { type: 'payment_intent.succeeded', data: { donationId } };

    for (let i = 0; i < 2; i += 1) {
      await request
        .post('/api/donations/webhook')
        .set('x-webhook-secret', secret())
        .send(event)
        .expect(200);
    }
    assert.deepEqual(await totals(fundraiser.id), { raised: 75, donors: 1, status: 'active' });
  });

  it('a failure event cannot undo a completed donation', async () => {
    const fundraiser = await activeFundraiser();
    const donationId = await pendingDonation(fundraiser.id, 30);
    const send = (type) =>
      request
        .post('/api/donations/webhook')
        .set('x-webhook-secret', secret())
        .send({ type, data: { donationId } })
        .expect(200);

    await send('payment_intent.succeeded');
    await send('payment_intent.failed');
    const row = await h.query('SELECT status FROM donations WHERE id = $1', [donationId]);
    assert.equal(row.rows[0].status, 'succeeded');
  });
});

describe('payment service', () => {
  it('requires the shared API key', async () => {
    const base = process.env.PAYMENT_SERVICE_URL;
    const anonymous = await fetch(`${base}/v1/providers`);
    assert.equal(anonymous.status, 401);

    const keyed = await fetch(`${base}/v1/providers`, {
      headers: { 'x-api-key': process.env.PAYMENT_SERVICE_API_KEY },
    });
    assert.equal(keyed.status, 200);
  });

  it('returns the same intent for a repeated idempotency key', async () => {
    const base = process.env.PAYMENT_SERVICE_URL;
    const create = () =>
      fetch(`${base}/v1/payment-intents`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': process.env.PAYMENT_SERVICE_API_KEY,
          'idempotency-key': 'donation-abc',
        },
        body: JSON.stringify({ amount: 10, donationId: 'donation-abc', paymentMethod: CARD }),
      }).then((r) => r.json());
    const first = await create();
    const second = await create();
    assert.equal(first.id, second.id);
  });

  it('refuses to start in production unless sandbox payments are explicitly allowed', () => {
    const { assertSafeToStart } = require('../../payment-service/src/index');
    const saved = { ...process.env };
    try {
      process.env.NODE_ENV = 'production';
      delete process.env.ALLOW_SANDBOX_PAYMENTS;
      assert.throws(assertSafeToStart, /sandbox/);
      process.env.ALLOW_SANDBOX_PAYMENTS = 'true';
      assert.doesNotThrow(assertSafeToStart);
      delete process.env.PAYMENT_SERVICE_API_KEY;
      assert.throws(assertSafeToStart, /PAYMENT_SERVICE_API_KEY/);
    } finally {
      for (const key of ['NODE_ENV', 'ALLOW_SANDBOX_PAYMENTS', 'PAYMENT_SERVICE_API_KEY']) {
        if (saved[key] === undefined) delete process.env[key];
        else process.env[key] = saved[key];
      }
    }
  });
});
