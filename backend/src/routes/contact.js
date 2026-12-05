const express = require('express');
const { body, validationResult } = require('express-validator');
const db = require('../config/db');
const { authRequired, optionalAuth } = require('../middleware/auth');
const { limits } = require('../middleware/rateLimit');

const router = express.Router();

function mapReply(row) {
  return {
    id: row.id,
    body: row.body,
    createdAt: row.created_at,
    author: {
      id: row.author_id,
      firstName: row.author_first_name,
      lastName: row.author_last_name,
    },
  };
}

router.post(
  '/',
  limits.contact,
  optionalAuth,
  [
    body('name').trim().isLength({ min: 2, max: 120 }).withMessage('Name is required'),
    body('phone').trim().isLength({ min: 7, max: 40 }).withMessage('Phone number is required'),
    body('message').trim().isLength({ min: 10, max: 5000 }).withMessage('Message is required'),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        error: errors
          .array()
          .map((e) => e.msg)
          .join(' · '),
        errors: errors.array(),
      });
    }

    const { name, phone, message } = req.body;
    const userId = req.user?.id || null;

    const result = await db.query(
      `INSERT INTO contact_messages (user_id, name, phone, message)
       VALUES ($1, $2, $3, $4)
       RETURNING id, ref, created_at, user_id`,
      [userId, name.trim(), phone.trim(), message.trim()]
    );

    return res.status(201).json({
      ok: true,
      message: userId
        ? 'Thanks — your message was sent. Staff replies will appear in your Messages inbox.'
        : 'Thanks — your message was sent to the huluFund team.',
      id: result.rows[0].id,
      ref: result.rows[0].ref,
      createdAt: result.rows[0].created_at,
      linkedToAccount: Boolean(result.rows[0].user_id),
    });
  }
);

/** Signed-in users: unread inbox count (admin notices + staff replies) */
router.get('/unread-count', authRequired, async (req, res) => {
  const result = await db.query(
    `SELECT COUNT(*)::int AS count
     FROM contact_messages
     WHERE user_id = $1 AND unread_for_user = TRUE`,
    [req.user.id]
  );
  return res.json({ count: result.rows[0].count || 0 });
});

/** Mark all of the current user's inbox threads as read */
router.post('/mark-read', authRequired, async (req, res) => {
  const result = await db.query(
    `UPDATE contact_messages
     SET unread_for_user = FALSE,
         user_read_at = NOW()
     WHERE user_id = $1 AND unread_for_user = TRUE
     RETURNING id`,
    [req.user.id]
  );
  return res.json({ ok: true, marked: result.rowCount || 0 });
});

/** Signed-in users: their contact threads + staff replies */
router.get('/mine', authRequired, async (req, res) => {
  const threads = await db.query(
    `SELECT id, ref, name, phone, message, status, origin, related_report_id,
            unread_for_user, created_at
     FROM contact_messages
     WHERE user_id = $1
     ORDER BY created_at DESC
     LIMIT 50`,
    [req.user.id]
  );

  const messages = [];
  for (const row of threads.rows) {
    const replies = await db.query(
      `SELECT r.id, r.body, r.created_at, r.author_id,
              u.first_name AS author_first_name, u.last_name AS author_last_name
       FROM contact_message_replies r
       JOIN users u ON u.id = r.author_id
       WHERE r.message_id = $1
       ORDER BY r.created_at ASC`,
      [row.id]
    );
    messages.push({
      id: row.id,
      ref: row.ref,
      name: row.name,
      phone: row.phone,
      message: row.message,
      status: row.status,
      origin: row.origin || 'user',
      relatedReportId: row.related_report_id || null,
      unread: Boolean(row.unread_for_user),
      createdAt: row.created_at,
      replies: replies.rows.map(mapReply),
    });
  }

  return res.json({ messages });
});

module.exports = router;
