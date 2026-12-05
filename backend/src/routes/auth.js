const express = require('express');
const bcrypt = require('bcryptjs');
const { body, validationResult } = require('express-validator');
const db = require('../config/db');
const {
  issueSession,
  rotateRefreshToken,
  revokeRefreshToken,
  revokeAllRefreshTokens,
  publicUser,
} = require('../utils/tokens');
const { authRequired } = require('../middleware/auth');
const { isStaffRole, isPublicAccountRole } = require('../middleware/staff');
const {
  normalizeDestination,
  generateOtpCode,
  hashOtp,
  compareOtp,
  otpExpiresAt,
  isDevOtpVisible,
  MAX_ATTEMPTS,
} = require('../utils/otp');
const { emailField, findUserByEmail } = require('../utils/email');
const { limits } = require('../middleware/rateLimit');

const router = express.Router();

const PHONE_PATTERN = /^\+\d{10,15}$/;

function firstErrorMessage(errors) {
  return errors.array().map((e) => `${e.path}: ${e.msg}`).join(' · ');
}

async function ensureKycRow(userId) {
  await db.query(
    `INSERT INTO kyc_verifications (user_id, status) VALUES ($1, 'not_started')
     ON CONFLICT (user_id) DO NOTHING`,
    [userId]
  );
}

const signupValidators = [
  emailField('email'),
  body('password').isLength({ min: 8 }).withMessage('Password must be at least 8 characters'),
  body('firstName').trim().isLength({ min: 1, max: 100 }).withMessage('First name is required'),
  body('lastName').trim().isLength({ min: 1, max: 100 }).withMessage('Last name is required'),
  body('phone').optional({ values: 'falsy' }).isString(),
  body('locale').optional().isIn(['en', 'am', 'om']),
  body('countryCode').optional().isAlpha().isLength({ min: 2, max: 2 }),
];

router.post('/signup', limits.signup, signupValidators, async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ error: firstErrorMessage(errors), errors: errors.array() });
  }

  const {
    email,
    password,
    firstName,
    lastName,
    phone,
    locale = 'en',
    countryCode = 'ET',
  } = req.body;

  if (await findUserByEmail(db, email)) {
    return res.status(409).json({ error: 'An account with this email already exists' });
  }

  const normalizedPhone = phone ? normalizeDestination('phone', phone) : null;
  if (normalizedPhone && !PHONE_PATTERN.test(normalizedPhone)) {
    return res.status(400).json({ error: 'Enter a valid phone number including country code' });
  }
  if (normalizedPhone) {
    const phoneTaken = await db.query('SELECT id FROM users WHERE phone = $1', [normalizedPhone]);
    if (phoneTaken.rows.length) {
      return res.status(409).json({ error: 'An account with this phone number already exists' });
    }
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const result = await db.query(
    `INSERT INTO users (email, password_hash, first_name, last_name, phone, locale, country_code, role)
     VALUES ($1, $2, $3, $4, $5, $6, $7, 'member')
     RETURNING *`,
    [email, passwordHash, firstName, lastName, normalizedPhone, locale, countryCode.toUpperCase()]
  );

  const user = result.rows[0];
  await ensureKycRow(user.id);

  return res.status(201).json({ ...(await issueSession(user, req)), user: publicUser(user) });
});

/** Password sign-in by email, or by phone for accounts created with a phone code. */
async function findUserByLogin(login) {
  const value = String(login || '').trim();
  if (value.includes('@')) return findUserByEmail(db, value.toLowerCase());
  const phone = normalizeDestination('phone', value);
  if (!PHONE_PATTERN.test(phone)) return null;
  const result = await db.query('SELECT * FROM users WHERE phone = $1', [phone]);
  return result.rows[0] || null;
}

router.post(
  '/signin',
  limits.signinPerIp,
  limits.signinPerLogin,
  [
    body('email').trim().notEmpty().withMessage('Email or phone is required'),
    body('password').notEmpty().withMessage('Password is required'),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ error: firstErrorMessage(errors), errors: errors.array() });
    }

    const { email, password } = req.body;
    const user = await findUserByLogin(email);
    if (!user || !user.password_hash) {
      return res.status(401).json({
        error:
          user && user.is_active
            ? 'This account has no password yet. Sign in with a one-time code, then set a password in Settings.'
            : 'Invalid email or password',
      });
    }

    const ok = await bcrypt.compare(password, user.password_hash);
    if (!ok) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    if (!user.is_active) {
      return res.status(403).json({
        error: 'This account is deactivated. Contact huluFund support to reactivate it.',
      });
    }

    if (isStaffRole(user.role)) {
      return res.status(403).json({
        error: 'Staff accounts sign in through the admin console, not the public app.',
      });
    }

    return res.json({ ...(await issueSession(user, req)), user: publicUser(user) });
  }
);

router.post(
  '/refresh',
  limits.refresh,
  [body('refreshToken').isString().notEmpty()],
  async (req, res) => {
    const session = validationResult(req).isEmpty()
      ? await rotateRefreshToken(req.body.refreshToken, req)
      : null;
    if (!session) {
      return res.status(401).json({ error: 'Session expired. Please sign in again.' });
    }
    return res.json({
      token: session.token,
      refreshToken: session.refreshToken,
      user: isStaffRole(session.user.role) ? undefined : publicUser(session.user),
    });
  }
);

router.post('/signout', async (req, res) => {
  await revokeRefreshToken(req.body?.refreshToken);
  return res.json({ ok: true });
});

router.post(
  '/otp/request',
  limits.otpRequestPerIp,
  limits.otpRequestPerDestination,
  [
    body('channel').isIn(['email', 'phone']),
    body('destination').trim().isLength({ min: 5, max: 255 }),
    body('purpose').optional().isIn(['signup', 'signin']),
    body('firstName').optional({ nullable: true }).trim().isLength({ max: 100 }),
    body('lastName').optional({ nullable: true }).trim().isLength({ max: 100 }),
    body('locale').optional().isIn(['en', 'am', 'om']),
    body('countryCode').optional().isLength({ min: 2, max: 2 }),
  ],
  async (req, res) => {
    // No SMS/email provider is wired yet: never claim a code was sent when it cannot arrive.
    if (!isDevOtpVisible()) {
      return res.status(503).json({
        error: 'One-time codes are not available yet. Please use your email and password.',
      });
    }

    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ error: firstErrorMessage(errors), errors: errors.array() });
    }

    const {
      channel,
      purpose = 'signup',
      firstName = '',
      lastName = '',
      locale = 'en',
      countryCode = 'ET',
    } = req.body;
    const destination = normalizeDestination(channel, req.body.destination);

    if (channel === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(destination)) {
      return res.status(400).json({ error: 'Enter a valid email address' });
    }
    if (channel === 'phone' && !/^\+\d{10,15}$/.test(destination)) {
      return res.status(400).json({ error: 'Enter a valid phone number including country code' });
    }

    if (purpose === 'signup') {
      if (!firstName.trim() || !lastName.trim()) {
        return res.status(400).json({ error: 'First and last name are required to sign up' });
      }
      if (channel === 'email') {
        if (await findUserByEmail(db, destination)) {
          return res.status(409).json({ error: 'An account with this email already exists' });
        }
      } else {
        const existing = await db.query('SELECT id FROM users WHERE phone = $1', [destination]);
        if (existing.rows.length) {
          return res.status(409).json({ error: 'An account with this phone number already exists' });
        }
      }
    } else {
      const existing =
        channel === 'email'
          ? await findUserByEmail(db, destination, { activeOnly: true })
          : (
              await db.query('SELECT id FROM users WHERE phone = $1 AND is_active = TRUE', [
                destination,
              ])
            ).rows[0];
      if (!existing) {
        return res.status(404).json({ error: 'No account found for that contact' });
      }
    }

    const code = generateOtpCode();
    const codeHash = await hashOtp(code);
    await db.query(
      `UPDATE auth_otps SET consumed_at = NOW()
       WHERE destination = $1 AND channel = $2 AND purpose = $3 AND consumed_at IS NULL`,
      [destination, channel, purpose]
    );
    await db.query(
      `INSERT INTO auth_otps
         (channel, destination, purpose, code_hash, first_name, last_name, locale, country_code, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        channel,
        destination,
        purpose,
        codeHash,
        firstName.trim() || null,
        lastName.trim() || null,
        locale,
        countryCode.toUpperCase(),
        otpExpiresAt(),
      ]
    );

    console.log(`[otp] ${purpose} ${channel} ${destination} => ${code}`);

    const payload = {
      ok: true,
      channel,
      destination,
      purpose,
      expiresInSeconds: 600,
      message:
        channel === 'email'
          ? 'We sent a verification code to your email.'
          : 'We sent a verification code to your phone.',
    };
    if (isDevOtpVisible()) payload.devCode = code;
    return res.json(payload);
  }
);

router.post(
  '/otp/verify',
  limits.otpVerifyPerIp,
  limits.otpVerifyPerDestination,
  [
    body('channel').isIn(['email', 'phone']),
    body('destination').trim().isLength({ min: 5, max: 255 }),
    body('code').trim().isLength({ min: 4, max: 8 }),
    body('purpose').optional().isIn(['signup', 'signin']),
    body('firstName').optional({ nullable: true }).trim().isLength({ max: 100 }),
    body('lastName').optional({ nullable: true }).trim().isLength({ max: 100 }),
    body('locale').optional().isIn(['en', 'am', 'om']),
    body('countryCode').optional().isLength({ min: 2, max: 2 }),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ error: firstErrorMessage(errors), errors: errors.array() });
    }

    const {
      channel,
      purpose = 'signup',
      code,
      firstName = '',
      lastName = '',
      locale = 'en',
      countryCode = 'ET',
    } = req.body;
    const destination = normalizeDestination(channel, req.body.destination);

    const otpResult = await db.query(
      `SELECT * FROM auth_otps
       WHERE destination = $1 AND channel = $2 AND purpose = $3 AND consumed_at IS NULL
       ORDER BY created_at DESC
       LIMIT 1`,
      [destination, channel, purpose]
    );
    const otp = otpResult.rows[0];
    if (!otp) {
      return res.status(400).json({ error: 'No active verification code. Request a new one.' });
    }
    if (new Date(otp.expires_at).getTime() < Date.now()) {
      return res.status(400).json({ error: 'That code has expired. Request a new one.' });
    }
    if (otp.attempts >= MAX_ATTEMPTS) {
      return res.status(429).json({ error: 'Too many attempts. Request a new code.' });
    }

    const match = await compareOtp(code.trim(), otp.code_hash);
    if (!match) {
      await db.query(`UPDATE auth_otps SET attempts = attempts + 1 WHERE id = $1`, [otp.id]);
      return res.status(401).json({ error: 'Incorrect verification code' });
    }

    await db.query(`UPDATE auth_otps SET consumed_at = NOW() WHERE id = $1`, [otp.id]);

    let user;
    if (purpose === 'signin') {
      user =
        channel === 'email'
          ? await findUserByEmail(db, destination, { activeOnly: true })
          : (
              await db.query('SELECT * FROM users WHERE phone = $1 AND is_active = TRUE', [
                destination,
              ])
            ).rows[0];
      if (!user) {
        return res.status(404).json({ error: 'No account found for that contact' });
      }
      if (isStaffRole(user.role)) {
        return res.status(403).json({
          error: 'Staff accounts sign in through the admin console, not the public app.',
        });
      }
      if (channel === 'email' && !user.email_verified) {
        await db.query(`UPDATE users SET email_verified = TRUE, updated_at = NOW() WHERE id = $1`, [
          user.id,
        ]);
        user.email_verified = true;
      }
      if (channel === 'phone' && !user.phone_verified) {
        await db.query(`UPDATE users SET phone_verified = TRUE, updated_at = NOW() WHERE id = $1`, [
          user.id,
        ]);
        user.phone_verified = true;
      }
    } else {
      const resolvedFirst = (firstName || otp.first_name || '').trim();
      const resolvedLast = (lastName || otp.last_name || '').trim();
      if (!resolvedFirst || !resolvedLast) {
        return res.status(400).json({ error: 'First and last name are required' });
      }

      if (channel === 'email') {
        if (await findUserByEmail(db, destination)) {
          return res.status(409).json({ error: 'An account with this email already exists' });
        }
        const created = await db.query(
          `INSERT INTO users
             (email, password_hash, first_name, last_name, phone, locale, country_code, role, email_verified)
           VALUES ($1, NULL, $2, $3, NULL, $4, $5, 'member', TRUE)
           RETURNING *`,
          [
            destination,
            resolvedFirst,
            resolvedLast,
            otp.locale || locale,
            (otp.country_code || countryCode).toUpperCase(),
          ]
        );
        user = created.rows[0];
      } else {
        const existing = await db.query('SELECT id FROM users WHERE phone = $1', [destination]);
        if (existing.rows.length) {
          return res.status(409).json({ error: 'An account with this phone number already exists' });
        }
        const created = await db.query(
          `INSERT INTO users
             (email, password_hash, first_name, last_name, phone, locale, country_code, role, phone_verified)
           VALUES (NULL, NULL, $1, $2, $3, $4, $5, 'member', TRUE)
           RETURNING *`,
          [
            resolvedFirst,
            resolvedLast,
            destination,
            otp.locale || locale,
            (otp.country_code || countryCode).toUpperCase(),
          ]
        );
        user = created.rows[0];
      }
      await ensureKycRow(user.id);
    }

    return res.json({ ...(await issueSession(user, req)), user: publicUser(user) });
  }
);

router.get('/me', authRequired, async (req, res) => {
  const result = await db.query('SELECT * FROM users WHERE id = $1 AND is_active = TRUE', [
    req.user.id,
  ]);
  if (!result.rows[0]) {
    return res.status(401).json({ error: 'Account is deactivated or not found' });
  }
  const kyc = await db.query(
    'SELECT status, submitted_at, reviewed_at, rejection_reason FROM kyc_verifications WHERE user_id = $1',
    [req.user.id]
  );
  return res.json({
    user: publicUser(result.rows[0]),
    kyc: kyc.rows[0] || { status: 'not_started' },
  });
});

/** Public profile card for organizers / search */
router.get('/profiles/:id', async (req, res) => {
  const result = await db.query(
    `SELECT id, first_name, last_name, avatar_url, bio, profile_visibility, created_at,
            country_code, is_verified
     FROM users
     WHERE id = $1 AND is_active = TRUE AND role IN ('member', 'donor', 'organizer')`,
    [req.params.id]
  );
  const row = result.rows[0];
  if (!row) {
    return res.status(404).json({ error: 'User not found' });
  }

  const isPublic = (row.profile_visibility || 'private') === 'public';
  return res.json({
    profile: {
      id: row.id,
      firstName: row.first_name,
      lastName: row.last_name,
      avatarUrl: row.avatar_url || null,
      bio: isPublic ? row.bio || null : null,
      countryCode: isPublic ? row.country_code || null : null,
      createdAt: row.created_at,
      isVerified: Boolean(row.is_verified),
      isPublic,
    },
  });
});

router.patch(
  '/me',
  authRequired,
  [
    body('firstName').optional().trim().isLength({ min: 1, max: 100 }),
    body('lastName').optional().trim().isLength({ min: 1, max: 100 }),
    body('phone').optional({ nullable: true }).isString(),
    body('locale').optional().isIn(['en', 'am', 'om']),
    body('avatarUrl')
      .optional({ nullable: true })
      .isString()
      .custom((value) => value === '' || /^\/uploads\/[\w.-]+$/.test(value))
      .withMessage('Upload a profile photo first'),
    body('bio').optional({ nullable: true }).isString().isLength({ max: 2000 }),
    body('profileVisibility').optional().isIn(['private', 'public']),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ error: firstErrorMessage(errors), errors: errors.array() });
    }

    const { firstName, lastName, phone, locale, avatarUrl, bio, profileVisibility } = req.body;
    const normalizedPhone =
      phone === undefined || phone === null
        ? null
        : String(phone).trim() === ''
          ? ''
          : normalizeDestination('phone', phone);

    if (normalizedPhone) {
      if (!PHONE_PATTERN.test(normalizedPhone)) {
        return res.status(400).json({ error: 'Enter a valid phone number including country code' });
      }
      const taken = await db.query('SELECT id FROM users WHERE phone = $1 AND id <> $2', [
        normalizedPhone,
        req.user.id,
      ]);
      if (taken.rows.length) {
        return res.status(409).json({ error: 'An account with this phone number already exists' });
      }
    }

    const result = await db.query(
      `UPDATE users SET
         first_name = COALESCE($1, first_name),
         last_name = COALESCE($2, last_name),
         phone_verified = CASE
           WHEN $3::text IS NULL THEN phone_verified
           WHEN NULLIF($3, '') IS DISTINCT FROM phone THEN FALSE
           ELSE phone_verified
         END,
         phone = CASE WHEN $3::text IS NULL THEN phone WHEN $3 = '' THEN NULL ELSE $3 END,
         locale = COALESCE($4, locale),
         avatar_url = CASE WHEN $5::text IS NULL THEN avatar_url ELSE NULLIF($5, '') END,
         bio = COALESCE($6, bio),
         profile_visibility = COALESCE($7, profile_visibility),
         updated_at = NOW()
       WHERE id = $8
       RETURNING *`,
      [
        firstName || null,
        lastName || null,
        phone === undefined ? null : normalizedPhone,
        locale || null,
        avatarUrl ?? null,
        bio ?? null,
        profileVisibility || null,
        req.user.id,
      ]
    );
    return res.json({ user: publicUser(result.rows[0]) });
  }
);

router.post(
  '/me/password',
  authRequired,
  [
    body('currentPassword').optional({ values: 'falsy' }).isString(),
    body('newPassword')
      .isString()
      .isLength({ min: 8, max: 200 })
      .withMessage('New password must be at least 8 characters'),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ error: firstErrorMessage(errors), errors: errors.array() });
    }

    const { currentPassword, newPassword } = req.body;
    const result = await db.query('SELECT * FROM users WHERE id = $1', [req.user.id]);
    const user = result.rows[0];
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Accounts created with a one-time code have no password yet and may set one directly.
    if (user.password_hash) {
      if (!currentPassword) {
        return res.status(400).json({ error: 'Current password is required' });
      }
      const ok = await bcrypt.compare(currentPassword, user.password_hash);
      if (!ok) {
        return res.status(400).json({ error: 'Current password is incorrect' });
      }
      if (currentPassword === newPassword) {
        return res.status(400).json({ error: 'New password must be different from the current one' });
      }
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);
    const updated = await db.query(
      `UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2 RETURNING *`,
      [passwordHash, req.user.id]
    );

    // Sign out every other device; keep this one signed in with a fresh session.
    await revokeAllRefreshTokens(req.user.id);
    const session = await issueSession(updated.rows[0], req);
    return res.json({ ok: true, ...session, user: publicUser(updated.rows[0]) });
  }
);

router.post('/me/deactivate', authRequired, async (req, res) => {
  if (!isPublicAccountRole(req.user.role)) {
    return res.status(403).json({
      error: 'Staff accounts cannot be deactivated here. Use the admin console.',
    });
  }

  // Member self-deactivate — leave deactivated_by empty so staff "Deactivated by" stays accurate.
  const result = await db.query(
    `UPDATE users SET
       is_active = FALSE,
       deactivated_at = NOW(),
       deactivated_by = NULL,
       updated_at = NOW()
     WHERE id = $1 AND is_active = TRUE
     RETURNING id`,
    [req.user.id]
  );

  if (!result.rows[0]) {
    return res.status(400).json({ error: 'Account is already deactivated' });
  }

  await revokeAllRefreshTokens(req.user.id);
  return res.json({ ok: true });
});

module.exports = router;
