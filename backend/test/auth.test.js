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

const auth = (token) => ({ Authorization: `Bearer ${token}` });

function withNodeEnv(value, fn) {
  const previous = process.env.NODE_ENV;
  process.env.NODE_ENV = value;
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      process.env.NODE_ENV = previous;
    });
}

describe('sessions', () => {
  it('signs up, signs in, and rotates refresh tokens one-time', async () => {
    const member = await h.signUpMember(request);
    const signin = await request
      .post('/api/auth/signin')
      .send({ email: member.email, password: member.password })
      .expect(200);
    assert.ok(signin.body.token && signin.body.refreshToken);

    const rotated = await request
      .post('/api/auth/refresh')
      .send({ refreshToken: signin.body.refreshToken })
      .expect(200);
    assert.notEqual(rotated.body.refreshToken, signin.body.refreshToken);

    await request
      .post('/api/auth/refresh')
      .send({ refreshToken: signin.body.refreshToken })
      .expect(401);
  });

  it('rejects a wrong password without revealing whether the account exists', async () => {
    const member = await h.signUpMember(request);
    const wrong = await request
      .post('/api/auth/signin')
      .send({ email: member.email, password: 'not-the-password' })
      .expect(401);
    const unknown = await request
      .post('/api/auth/signin')
      .send({ email: 'nobody@example.test', password: 'not-the-password' })
      .expect(401);
    assert.equal(wrong.body.error, unknown.body.error);
  });

  it('keeps staff and members on their own sign-in pages', async () => {
    const staff = await h.createStaff(request, 'manager');
    await request
      .post('/api/auth/signin')
      .send({ email: staff.email, password: staff.password })
      .expect(403);

    const member = await h.signUpMember(request);
    await request
      .post('/api/admin/signin')
      .send({ email: member.email, password: member.password })
      .expect(401);
  });
});

describe('rate limiting', () => {
  it('locks out repeated password guesses for one account', async () => {
    const member = await h.signUpMember(request);
    const statuses = [];
    for (let i = 0; i < 11; i += 1) {
      const res = await request
        .post('/api/auth/signin')
        .send({ email: member.email, password: `guess-${i}` });
      statuses.push(res.status);
    }
    assert.deepEqual(statuses.slice(0, 10), Array(10).fill(401));
    assert.equal(statuses[10], 429);

    const blocked = await request
      .post('/api/auth/signin')
      .send({ email: member.email, password: member.password });
    assert.equal(blocked.status, 429, 'the correct password is also refused while locked');
    assert.ok(Number(blocked.headers['retry-after']) > 0);
  });

  it('limits one-time-code attempts per destination', async () => {
    const destination = 'otp-limit@example.test';
    const statuses = [];
    for (let i = 0; i < 16; i += 1) {
      const res = await request.post('/api/auth/otp/verify').send({
        channel: 'email',
        destination,
        code: '000000',
        purpose: 'signin',
      });
      statuses.push(res.status);
    }
    assert.ok(!statuses.slice(0, 15).includes(429));
    assert.equal(statuses[15], 429);
  });

  it('limits public contact form submissions', async () => {
    let last;
    for (let i = 0; i < 11; i += 1) {
      last = await request.post('/api/contact').send({});
    }
    assert.equal(last.status, 429);
  });
});

describe('one-time codes', () => {
  it('are refused in production while no SMS/email provider exists', async () => {
    await withNodeEnv('production', async () => {
      const res = await request.post('/api/auth/otp/request').send({
        channel: 'email',
        destination: 'someone@example.test',
        purpose: 'signup',
        firstName: 'A',
        lastName: 'B',
      });
      assert.equal(res.status, 503);
      assert.equal(res.body.devCode, undefined);
    });
  });

  it('work end-to-end in development', async () => {
    const destination = `otp-${Date.now()}@example.test`;
    const requested = await request
      .post('/api/auth/otp/request')
      .send({ channel: 'email', destination, purpose: 'signup', firstName: 'Otp', lastName: 'User' })
      .expect(200);
    assert.match(requested.body.devCode, /^\d{4,8}$/);

    const verified = await request
      .post('/api/auth/otp/verify')
      .send({ channel: 'email', destination, purpose: 'signup', code: requested.body.devCode });
    assert.ok([200, 201].includes(verified.status), JSON.stringify(verified.body));
    assert.ok(verified.body.token);
  });
});

describe('access revocation', () => {
  it('deactivating a staff member ends their sessions immediately', async () => {
    const admin = await h.createStaff(request, 'super_admin');
    const manager = await h.createStaff(request, 'manager');
    await request.get('/api/admin/me').set(auth(manager.token)).expect(200);

    await request
      .patch(`/api/admin/staff/${manager.user.id}`)
      .set(auth(admin.token))
      .send({ isActive: false })
      .expect(200);

    await request.get('/api/admin/me').set(auth(manager.token)).expect(401);
    await request
      .post('/api/auth/refresh')
      .send({ refreshToken: manager.refreshToken })
      .expect(401);
  });

  it('resetting a staff password revokes existing refresh tokens', async () => {
    const admin = await h.createStaff(request, 'super_admin');
    const manager = await h.createStaff(request, 'manager');

    await request
      .patch(`/api/admin/staff/${manager.user.id}`)
      .set(auth(admin.token))
      .send({ password: 'A-brand-new-password' })
      .expect(200);

    await request
      .post('/api/auth/refresh')
      .send({ refreshToken: manager.refreshToken })
      .expect(401);
  });

  it('deactivating a member revokes their refresh tokens', async () => {
    const admin = await h.createStaff(request, 'super_admin');
    const member = await h.signUpMember(request);

    const res = await request
      .patch(`/api/admin/users/${member.user.urlKey}`)
      .set(auth(admin.token))
      .send({ isActive: false });
    assert.equal(res.status, 200, JSON.stringify(res.body));

    await request
      .post('/api/auth/refresh')
      .send({ refreshToken: member.refreshToken })
      .expect(401);
    await request.get('/api/auth/me').set(auth(member.token)).expect(401);
  });
});
