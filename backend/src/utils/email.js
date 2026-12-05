const { body } = require('express-validator');

/** Canonical email form across password, OTP, and staff flows: trimmed + lowercase. */
function emailField(field = 'email') {
  return body(field).trim().toLowerCase().isEmail().withMessage('Enter a valid email address');
}

/**
 * Accounts created before emails were canonicalised may be stored in the
 * express-validator `normalizeEmail()` form (e.g. Gmail dots removed).
 */
async function legacyNormalizedEmail(raw) {
  const fake = { body: { email: raw } };
  await body('email').normalizeEmail().run(fake);
  return fake.body.email;
}

async function findUserByEmail(db, email, { activeOnly = false } = {}) {
  const legacy = await legacyNormalizedEmail(email);
  const result = await db.query(
    `SELECT * FROM users
     WHERE (email = $1 OR email = $2) ${activeOnly ? 'AND is_active = TRUE' : ''}
     ORDER BY (email = $1) DESC
     LIMIT 1`,
    [email, legacy]
  );
  return result.rows[0] || null;
}

module.exports = { emailField, legacyNormalizedEmail, findUserByEmail };
