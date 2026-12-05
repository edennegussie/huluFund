const express = require('express');
const { body, validationResult, param } = require('express-validator');
const db = require('../config/db');
const { authRequired } = require('../middleware/auth');
const {
  RECEIVING_PLATFORMS,
  isReceivingPlatform,
  normalizeAccountNumber,
  mapUserReceivingAccount,
} = require('../utils/receivingAccounts');

const router = express.Router();

function sendValidationErrors(req, res) {
  const errors = validationResult(req);
  if (errors.isEmpty()) return false;
  const details = errors.array().map((e) => ({ field: e.path, message: e.msg, value: e.value }));
  res.status(400).json({
    error: details.map((d) => `${d.field}: ${d.message}`).join(' · '),
    errors: details,
  });
  return true;
}

/** List saved receiving accounts for the signed-in user (masked). */
router.get('/', authRequired, async (req, res) => {
  const result = await db.query(
    `SELECT * FROM user_receiving_accounts WHERE user_id = $1 ORDER BY platform ASC`,
    [req.user.id]
  );
  return res.json({
    platforms: RECEIVING_PLATFORMS,
    accounts: result.rows.map((row) => mapUserReceivingAccount(row, { includeFull: true })),
  });
});

/**
 * Upsert a receiving account for a platform.
 * Body: { platform, accountNumber }
 */
router.put(
  '/',
  authRequired,
  [
    body('platform')
      .trim()
      .custom((v) => isReceivingPlatform(v))
      .withMessage(`Platform must be one of: ${RECEIVING_PLATFORMS.join(', ')}`),
    body('accountNumber')
      .customSanitizer((v) => normalizeAccountNumber(v))
      .isLength({ min: 4, max: 100 })
      .withMessage('Account number must be between 4 and 100 characters'),
  ],
  async (req, res) => {
    if (sendValidationErrors(req, res)) return undefined;
    const platform = String(req.body.platform).toLowerCase();
    const accountNumber = normalizeAccountNumber(req.body.accountNumber);

    const result = await db.query(
      `INSERT INTO user_receiving_accounts (user_id, platform, account_number)
       VALUES ($1, $2, $3)
       ON CONFLICT (user_id, platform) DO UPDATE
         SET account_number = EXCLUDED.account_number, updated_at = NOW()
       RETURNING *`,
      [req.user.id, platform, accountNumber]
    );

    return res.json({
      account: mapUserReceivingAccount(result.rows[0], { includeFull: true }),
    });
  }
);

/** Remove a saved receiving account by platform. */
router.delete(
  '/:platform',
  authRequired,
  [
    param('platform')
      .custom((v) => isReceivingPlatform(v))
      .withMessage(`Platform must be one of: ${RECEIVING_PLATFORMS.join(', ')}`),
  ],
  async (req, res) => {
    if (sendValidationErrors(req, res)) return undefined;
    const platform = String(req.params.platform).toLowerCase();
    await db.query(`DELETE FROM user_receiving_accounts WHERE user_id = $1 AND platform = $2`, [
      req.user.id,
      platform,
    ]);
    return res.json({ ok: true, platform });
  }
);

module.exports = router;
