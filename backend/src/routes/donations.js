const crypto = require('crypto');
const express = require('express');
const { body, validationResult } = require('express-validator');
const db = require('../config/db');
const { authRequired, optionalAuth } = require('../middleware/auth');
const paymentClient = require('../services/paymentClient');
const { isReceivingPlatform } = require('../utils/receivingAccounts');
const { limits } = require('../middleware/rateLimit');

const router = express.Router();

const MAX_DONATION_AMOUNT = 10_000_000;

/** Strip destination account details before returning payment payloads to clients. */
function sanitizePaymentForClient(intent) {
  if (!intent || typeof intent !== 'object') return intent;
  const { destination, ...rest } = intent;
  if (!destination) return rest;
  return {
    ...rest,
    destination: {
      platform: destination.platform,
      accountLast4: destination.accountLast4 || undefined,
    },
  };
}

router.post(
  '/',
  limits.donation,
  optionalAuth,
  [
    body('fundraiserId')
      .optional()
      .isUUID()
      .withMessage('Choose a fundraiser to support'),
    body('campaignId')
      .optional()
      .isUUID()
      .withMessage('Choose a fundraiser to support'),
    body().custom((_, { req }) => {
      if (!req.body.fundraiserId && !req.body.campaignId) {
        throw new Error('Choose a fundraiser to support');
      }
      return true;
    }),
    body('amount')
      .isFloat({ gt: 0, max: MAX_DONATION_AMOUNT })
      .withMessage('Donation amount must be greater than 0 and at most 10,000,000'),
    body('tipAmount')
      .optional()
      .isFloat({ min: 0, max: MAX_DONATION_AMOUNT })
      .withMessage('Tip must be 0 or more'),
    body('isAnonymous').optional().isBoolean(),
    body('donorDisplayName')
      .optional({ values: 'falsy' })
      .isString()
      .trim()
      .isLength({ max: 120 })
      .withMessage('Display name must be 120 characters or less'),
    body('donorEmail')
      .optional({ values: 'falsy' })
      .trim()
      .toLowerCase()
      .isEmail()
      .withMessage('Enter a valid email address'),
    body('message')
      .optional({ values: 'falsy' })
      .isString()
      .trim()
      .isLength({ max: 1000 })
      .withMessage('Message must be 1000 characters or less'),
    body('paymentMethod').optional().isObject(),
  ],
  async (req, res) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({
          error: errors.array().map((e) => e.msg).join(' · '),
          errors: errors.array(),
        });
      }

      const {
        amount,
        tipAmount = 0,
        isAnonymous = false,
        donorDisplayName,
        donorEmail,
        message,
        paymentMethod = {},
      } = req.body;
      const campaignId = req.body.fundraiserId || req.body.campaignId;

      const campaign = await db.query(
        `SELECT id, title, currency, status, deleted_at FROM campaigns WHERE id = $1`,
        [campaignId]
      );
      if (
        !campaign.rows[0] ||
        campaign.rows[0].deleted_at ||
        campaign.rows[0].status !== 'active'
      ) {
        return res.status(404).json({ error: 'Active fundraiser not found' });
      }

      const displayName =
        String(donorDisplayName || '').trim() ||
        (req.user ? `${req.user.firstName} ${req.user.lastName}` : 'Supporter');

      const provider = String(paymentMethod.type || 'card').toLowerCase();

      let destination = null;
      if (provider !== 'card') {
        if (!isReceivingPlatform(provider)) {
          return res.status(400).json({
            error: `Unsupported payment method: ${provider}`,
            errors: [{ field: 'paymentMethod', message: `Unsupported payment method: ${provider}` }],
          });
        }
        const dest = await db.query(
          `SELECT platform, account_number
           FROM campaign_receiving_accounts
           WHERE campaign_id = $1 AND platform = $2`,
          [campaignId, provider]
        );
        if (!dest.rows[0]) {
          return res.status(400).json({
            error: 'This fundraiser does not accept that payment method',
            errors: [
              {
                field: 'paymentMethod',
                message: 'This fundraiser does not accept that payment method',
              },
            ],
          });
        }
        destination = {
          platform: dest.rows[0].platform,
          accountNumber: dest.rows[0].account_number,
        };
      }

      const donation = await db.query(
        `INSERT INTO donations (
           campaign_id, donor_id, amount, tip_amount, currency, is_anonymous,
           donor_display_name, donor_email, message, status, payment_provider
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'pending',$10)
         RETURNING *`,
        [
          campaignId,
          req.user?.id || null,
          amount,
          tipAmount,
          campaign.rows[0].currency,
          isAnonymous,
          isAnonymous ? null : displayName,
          donorEmail || req.user?.email || null,
          message || null,
          provider,
        ]
      );

      const row = donation.rows[0];
      const totalCharge = Number(amount) + Number(tipAmount);

      try {
        const intent = await paymentClient.createPaymentIntent({
          amount: totalCharge,
          currency: row.currency,
          donationId: row.id,
          campaignId,
          campaignTitle: campaign.rows[0].title,
          paymentMethod,
          destination,
          metadata: {
            tipAmount: String(tipAmount),
            donationAmount: String(amount),
          },
        });

        await db.query(
          `UPDATE donations SET payment_intent_id = $1, status = 'processing' WHERE id = $2`,
          [intent.id, row.id]
        );

        const payment = sanitizePaymentForClient(intent);

        if (intent.status === 'succeeded') {
          await finalizeDonation(row.id);
          const updated = await db.query('SELECT * FROM donations WHERE id = $1', [row.id]);
          return res.status(201).json({
            donation: mapDonation(updated.rows[0]),
            payment,
          });
        }

        return res.status(201).json({
          donation: mapDonation({ ...row, payment_intent_id: intent.id, status: 'processing' }),
          payment,
        });
      } catch (err) {
        await db.query(`UPDATE donations SET status = 'failed' WHERE id = $1`, [row.id]);
        if (!err.status) {
          console.error('Payment service unreachable:', err.message);
          return res.status(503).json({
            error: 'Payments are temporarily unavailable. You have not been charged — please try again shortly.',
          });
        }
        return res.status([400, 402].includes(err.status) ? err.status : 502).json({
          error: 'Payment provider error',
          detail: err.message,
        });
      }
    } catch (err) {
      console.error('Donation error', err);
      return res.status(500).json({ error: 'Could not process donation' });
    }
  }
);

router.get('/mine', authRequired, async (req, res) => {
  const result = await db.query(
    `SELECT d.*, c.title AS campaign_title, c.slug AS campaign_slug, c.ref AS campaign_ref,
            c.cover_image_url AS campaign_cover
     FROM donations d
     JOIN campaigns c ON c.id = d.campaign_id
     WHERE d.donor_id = $1
     ORDER BY d.created_at DESC`,
    [req.user.id]
  );
  res.json({ donations: result.rows.map(mapDonation) });
});

function webhookSecretMatches(presented) {
  const secret = process.env.PAYMENT_WEBHOOK_SECRET;
  if (!secret || typeof presented !== 'string') return false;
  const a = Buffer.from(presented);
  const b = Buffer.from(secret);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

router.post('/webhook', async (req, res) => {
  if (!webhookSecretMatches(req.get('x-webhook-secret'))) {
    return res.status(401).json({ error: 'Invalid webhook signature' });
  }

  const event = req.body;
  if (!event?.type || !event?.data?.donationId) {
    return res.status(400).json({ error: 'Invalid webhook payload' });
  }

  if (event.type === 'payment_intent.succeeded') {
    await finalizeDonation(event.data.donationId);
  }

  if (event.type === 'payment_intent.failed') {
    await db.query(
      `UPDATE donations SET status = 'failed' WHERE id = $1 AND status IN ('pending', 'processing')`,
      [event.data.donationId]
    );
  }

  return res.json({ received: true });
});

/** Idempotent: only the first transition to `succeeded` adds to the fundraiser totals. */
async function finalizeDonation(donationId) {
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    const updated = await client.query(
      `UPDATE donations SET status = 'succeeded'
       WHERE id = $1 AND status IN ('pending', 'processing')
       RETURNING campaign_id, amount`,
      [donationId]
    );
    if (updated.rows[0]) {
      const { campaign_id: campaignId, amount } = updated.rows[0];
      await client.query(
        `UPDATE campaigns SET
           amount_raised = amount_raised + $1,
           donor_count = donor_count + 1,
           status = CASE
             WHEN status = 'active' AND amount_raised + $1 >= goal_amount THEN 'completed'::campaign_status
             ELSE status
           END,
           updated_at = NOW()
         WHERE id = $2`,
        [amount, campaignId]
      );
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

function mapDonation(row) {
  return {
    id: row.id,
    ref: row.ref || null,
    fundraiserId: row.campaign_id,
    fundraiserRef: row.campaign_ref || null,
    fundraiserTitle: row.campaign_title,
    fundraiserSlug: row.campaign_slug,
    fundraiserCoverImageUrl: row.campaign_cover || null,
    amount: Number(row.amount),
    tipAmount: Number(row.tip_amount),
    currency: row.currency,
    isAnonymous: row.is_anonymous,
    donorDisplayName: row.is_anonymous ? 'Anonymous' : row.donor_display_name,
    message: row.message,
    status: row.status,
    paymentIntentId: row.payment_intent_id,
    createdAt: row.created_at,
  };
}

module.exports = router;
