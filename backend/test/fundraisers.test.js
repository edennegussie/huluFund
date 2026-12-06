const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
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

describe('organizer fundraiser endpoints', () => {
  it('GET /api/fundraisers/mine returns the organizer’s fundraisers', async () => {
    const owner = await h.signUpMember(request);
    const created = await h.createFundraiser(request, owner.token, { title: 'My own fundraiser' });
    assert.equal(created.status, 201, JSON.stringify(created.body));

    const res = await request.get('/api/fundraisers/mine').set(auth(owner.token)).expect(200);
    assert.ok(Array.isArray(res.body.fundraisers));
    assert.deepEqual(
      res.body.fundraisers.map((f) => f.id),
      [created.body.fundraiser.id]
    );
  });

  it('PATCH /api/fundraisers/:id saves and returns the updated fundraiser', async () => {
    const owner = await h.signUpMember(request);
    const { body } = await h.createFundraiser(request, owner.token);

    const res = await request
      .patch(`/api/fundraisers/${body.fundraiser.id}`)
      .set(auth(owner.token))
      .send({ title: 'Updated fundraiser title' })
      .expect(200);
    assert.equal(res.body.fundraiser.title, 'Updated fundraiser title');

    const row = await h.query('SELECT title FROM campaigns WHERE id = $1', [body.fundraiser.id]);
    assert.equal(row.rows[0].title, 'Updated fundraiser title');
  });

  it('only the organizer can edit or delete a fundraiser', async () => {
    const owner = await h.signUpMember(request);
    const stranger = await h.signUpMember(request);
    const { body } = await h.createFundraiser(request, owner.token);
    const id = body.fundraiser.id;

    const patch = await request
      .patch(`/api/fundraisers/${id}`)
      .set(auth(stranger.token))
      .send({ title: 'Hijacked fundraiser title' });
    assert.ok([403, 404].includes(patch.status), `PATCH by stranger returned ${patch.status}`);

    const del = await request.delete(`/api/fundraisers/${id}`).set(auth(stranger.token));
    assert.ok([403, 404].includes(del.status), `DELETE by stranger returned ${del.status}`);

    await request.patch(`/api/fundraisers/${id}`).send({ title: 'No auth at all' }).expect(401);

    const row = await h.query('SELECT title, deleted_at FROM campaigns WHERE id = $1', [id]);
    assert.equal(row.rows[0].title, 'Help with medical bills');
    assert.equal(row.rows[0].deleted_at, null);
  });

  it('creation is all-or-nothing when a receiving account is rejected', async () => {
    const owner = await h.signUpMember(request);
    const title = `Atomic create ${crypto.randomUUID()}`;

    const res = await h.createFundraiser(request, owner.token, {
      title,
      receivingAccounts: [{ platform: 'telebirr', userReceivingAccountId: crypto.randomUUID() }],
    });
    assert.equal(res.status, 400, JSON.stringify(res.body));

    const rows = await h.query('SELECT id FROM campaigns WHERE title = $1', [title]);
    assert.equal(rows.rows.length, 0, 'no half-created fundraiser may remain');
  });

  it('publishing requires a receiving account', async () => {
    const owner = await h.signUpMember(request);
    const res = await h.createFundraiser(request, owner.token, { receivingAccounts: [] });
    assert.equal(res.status, 400);
  });
});

describe('media URLs', () => {
  it('rejects cover images that point at private uploads or non-http schemes', async () => {
    const owner = await h.signUpMember(request);
    for (const coverImageUrl of [
      'https://attacker.example/api/uploads/private/steal.png',
      'javascript:alert(1)',
      '//attacker.example/x.png',
      'http://insecure.example/x.png',
      '/api/uploads/private/someone-else.pdf',
    ]) {
      const res = await h.createFundraiser(request, owner.token, { coverImageUrl });
      assert.equal(res.status, 400, `${coverImageUrl} was accepted`);
    }
  });

  it('accepts uploaded and https images, and drops unsafe gallery items', async () => {
    const owner = await h.signUpMember(request);
    const res = await h.createFundraiser(request, owner.token, {
      coverImageUrl: '/uploads/cover.jpg',
      media: [
        { type: 'image', url: '/uploads/cover.jpg' },
        { type: 'image', url: 'https://cdn.example/photo.jpg' },
        { type: 'image', url: 'https://attacker.example/api/uploads/private/x.png' },
        { type: 'image', url: 'javascript:alert(1)' },
      ],
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));

    const media = await h.query(
      'SELECT media_url AS url FROM campaign_media WHERE campaign_id = $1 ORDER BY sort_order',
      [res.body.fundraiser.id]
    );
    assert.deepEqual(
      media.rows.map((r) => r.url),
      ['/uploads/cover.jpg', 'https://cdn.example/photo.jpg']
    );
  });

  it('rejects unsafe photos on fundraiser updates', async () => {
    const owner = await h.signUpMember(request);
    const { body } = await h.createFundraiser(request, owner.token);
    const res = await request
      .post(`/api/fundraisers/${body.fundraiser.id}/updates`)
      .set(auth(owner.token))
      .send({
        title: 'Progress',
        body: 'We are making progress, thank you everyone.',
        mediaUrl: 'https://attacker.example/api/uploads/private/x.png',
      });
    assert.equal(res.status, 400, JSON.stringify(res.body));
  });
});

describe('boot migrations', () => {
  it('leave USD fundraisers and their totals untouched', async () => {
    const owner = await h.signUpMember(request);
    const { body } = await h.createFundraiser(request, owner.token, {
      currency: 'USD',
      goalAmount: 500,
    });
    await h.query('UPDATE campaigns SET amount_raised = 120 WHERE id = $1', [body.fundraiser.id]);

    const { runMigrations } = require('../src/bootstrap');
    await runMigrations();

    const row = await h.query(
      'SELECT currency, goal_amount, amount_raised FROM campaigns WHERE id = $1',
      [body.fundraiser.id]
    );
    assert.equal(row.rows[0].currency, 'USD');
    assert.equal(Number(row.rows[0].goal_amount), 500);
    assert.equal(Number(row.rows[0].amount_raised), 120);
  });

  it('never attach demo photos to real fundraisers', async () => {
    const owner = await h.signUpMember(request);
    const { body } = await h.createFundraiser(request, owner.token);
    const { seedDemoData } = require('../src/bootstrap');
    await seedDemoData();

    const media = await h.query('SELECT media_url FROM campaign_media WHERE campaign_id = $1', [
      body.fundraiser.id,
    ]);
    assert.equal(media.rows.length, 0);
  });

  it('can run concurrently without failing', async () => {
    const { runMigrations } = require('../src/bootstrap');
    await Promise.all([runMigrations(), runMigrations()]);
  });
});

describe('staff fundraiser views', () => {
  it('GET /api/admin/fundraisers/:id returns the fundraiser to staff', async () => {
    const staff = await h.createStaff(request, 'manager');
    const owner = await h.signUpMember(request);
    const { body } = await h.createFundraiser(request, owner.token);

    const res = await request
      .get(`/api/admin/fundraisers/${body.fundraiser.id}`)
      .set(auth(staff.token))
      .expect(200);
    assert.equal(res.body.fundraiser.id, body.fundraiser.id);
  });

  it('is closed to members and anonymous callers', async () => {
    const member = await h.signUpMember(request);
    const { body } = await h.createFundraiser(request, member.token);
    await request
      .get(`/api/admin/fundraisers/${body.fundraiser.id}`)
      .set(auth(member.token))
      .expect(403);
    await request.get(`/api/admin/fundraisers/${body.fundraiser.id}`).expect(401);
    await request.get('/api/admin/staff').set(auth(member.token)).expect(403);
  });

  it('managers cannot manage staff', async () => {
    const manager = await h.createStaff(request, 'manager');
    await request.get('/api/admin/staff').set(auth(manager.token)).expect(403);
  });
});

describe('short share links', () => {
  const saved = {};
  before(() => {
    saved.SHORT_LINK_BASE = process.env.SHORT_LINK_BASE;
    saved.WEB_APP_URL = process.env.WEB_APP_URL;
    delete process.env.SHORT_LINK_BASE;
    process.env.WEB_APP_URL = 'https://web.example.test/';
  });
  after(() => {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it('short URLs live on the web app unless a short domain is configured', async () => {
    const owner = await h.signUpMember(request);
    const { body } = await h.createFundraiser(request, owner.token);
    const { shortCode, shortUrl } = body.fundraiser;
    assert.match(shortCode, /^[0-9a-f]{9}$/);
    assert.equal(shortUrl, `https://web.example.test/${shortCode}`);

    process.env.SHORT_LINK_BASE = 'https://hulu.example';
    const res = await request.get(`/api/fundraisers/${body.fundraiser.slug}`).expect(200);
    assert.equal(res.body.fundraiser.shortUrl, `https://hulu.example/${shortCode}`);
    delete process.env.SHORT_LINK_BASE;
  });

  it('maps every new fundraiser’s code to its long path in short_links', async () => {
    const owner = await h.signUpMember(request);
    const { body } = await h.createFundraiser(request, owner.token);
    const row = await h.query(
      'SELECT code, target_path, campaign_id, click_count FROM short_links WHERE campaign_id = $1',
      [body.fundraiser.id]
    );
    assert.deepEqual(row.rows[0], {
      code: body.fundraiser.shortCode,
      target_path: `/fundraisers/${body.fundraiser.slug}`,
      campaign_id: body.fundraiser.id,
      click_count: 0,
    });
  });

  it('resolves a public fundraiser’s code case-insensitively and counts clicks', async () => {
    const owner = await h.signUpMember(request);
    const { body } = await h.createFundraiser(request, owner.token);
    const { shortCode, slug } = body.fundraiser;

    const res = await request.get(`/api/short-links/${shortCode.toUpperCase()}`).expect(200);
    assert.deepEqual(res.body, { path: `/fundraisers/${slug}` });

    const redirect = await request.get(`/${shortCode}`).expect(302);
    assert.equal(redirect.headers.location, `https://web.example.test/fundraisers/${slug}`);

    const row = await h.query(
      'SELECT click_count, last_clicked_at FROM short_links WHERE code = $1',
      [shortCode]
    );
    assert.equal(row.rows[0].click_count, 2);
    assert.ok(row.rows[0].last_clicked_at);
  });

  it('does not resolve drafts, deleted fundraisers or malformed codes', async () => {
    const owner = await h.signUpMember(request);
    const draft = await h.createFundraiser(request, owner.token, { publish: false });
    await request.get(`/api/short-links/${draft.body.fundraiser.shortCode}`).expect(404);

    const live = await h.createFundraiser(request, owner.token);
    await request.delete(`/api/fundraisers/${live.body.fundraiser.id}`).set(auth(owner.token));
    await request.get(`/api/short-links/${live.body.fundraiser.shortCode}`).expect(404);
    const redirect = await request.get(`/${live.body.fundraiser.shortCode}`).expect(302);
    assert.equal(redirect.headers.location, 'https://web.example.test/');

    await request.get('/api/short-links/not-a-code').expect(404);
    const clicks = await h.query('SELECT click_count FROM short_links WHERE code = $1', [
      draft.body.fundraiser.shortCode,
    ]);
    assert.equal(clicks.rows[0].click_count, 0);
  });
});
