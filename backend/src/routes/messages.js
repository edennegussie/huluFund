const express = require('express');
const { body, validationResult } = require('express-validator');
const db = require('../config/db');
const { authRequired } = require('../middleware/auth');
const { isStaffRole } = require('../middleware/staff');
const { limits } = require('../middleware/rateLimit');

const router = express.Router();

function orderedPair(userA, userB) {
  return userA < userB ? [userA, userB] : [userB, userA];
}

async function loadPeer(userId) {
  const result = await db.query(
    `SELECT id, first_name, last_name, avatar_url, is_verified, is_active
     FROM users WHERE id = $1`,
    [userId]
  );
  const row = result.rows[0];
  if (!row || !row.is_active) return null;
  return {
    id: row.id,
    firstName: row.first_name,
    lastName: row.last_name,
    avatarUrl: row.avatar_url || null,
    isVerified: Boolean(row.is_verified),
  };
}

async function getOrCreateConversation(userId, peerUserId, campaignId = null) {
  const [low, high] = orderedPair(userId, peerUserId);
  const existing = await db.query(
    `SELECT * FROM user_conversations
     WHERE user_low_id = $1 AND user_high_id = $2`,
    [low, high]
  );
  if (existing.rows[0]) {
    if (campaignId && !existing.rows[0].campaign_id) {
      await db.query(
        `UPDATE user_conversations SET campaign_id = $1 WHERE id = $2`,
        [campaignId, existing.rows[0].id]
      );
      existing.rows[0].campaign_id = campaignId;
    }
    return existing.rows[0];
  }

  const inserted = await db.query(
    `INSERT INTO user_conversations (user_low_id, user_high_id, campaign_id)
     VALUES ($1, $2, $3)
     RETURNING *`,
    [low, high, campaignId]
  );
  return inserted.rows[0];
}

function unreadForViewer(row, viewerId) {
  const lastMessageAt = row.last_message_at ? new Date(row.last_message_at) : null;
  if (!lastMessageAt) return false;
  const isLow = viewerId === row.user_low_id;
  const lastRead = isLow ? row.low_last_read_at : row.high_last_read_at;
  if (!lastRead) return true;
  return lastMessageAt > new Date(lastRead);
}

async function mapConversation(row, viewerId) {
  const peerId = viewerId === row.user_low_id ? row.user_high_id : row.user_low_id;
  const peer = await loadPeer(peerId);
  let fundraiser = null;
  if (row.campaign_id) {
    const camp = await db.query(
      `SELECT id, title, slug FROM campaigns WHERE id = $1 AND deleted_at IS NULL`,
      [row.campaign_id]
    );
    if (camp.rows[0]) {
      fundraiser = {
        id: camp.rows[0].id,
        title: camp.rows[0].title,
        slug: camp.rows[0].slug,
      };
    }
  }
  return {
    id: row.id,
    ref: row.ref,
    peer,
    fundraiser,
    preview: row.last_message_preview || '',
    latestAt: row.last_message_at || row.updated_at || row.created_at,
    unread: unreadForViewer(row, viewerId),
    createdAt: row.created_at,
  };
}

/** Combined unread: contact/support + direct messages */
router.get('/unread-count', authRequired, async (req, res) => {
  const contact = await db.query(
    `SELECT COUNT(*)::int AS count
     FROM contact_messages
     WHERE user_id = $1 AND unread_for_user = TRUE`,
    [req.user.id]
  );

  const dms = await db.query(
    `SELECT COUNT(*)::int AS count
     FROM user_conversations uc
     WHERE (uc.user_low_id = $1 OR uc.user_high_id = $1)
       AND uc.last_message_at IS NOT NULL
       AND (
         (uc.user_low_id = $1 AND (uc.low_last_read_at IS NULL OR uc.last_message_at > uc.low_last_read_at))
         OR
         (uc.user_high_id = $1 AND (uc.high_last_read_at IS NULL OR uc.last_message_at > uc.high_last_read_at))
       )`,
    [req.user.id]
  );

  const contactCount = contact.rows[0].count || 0;
  const directCount = dms.rows[0].count || 0;
  return res.json({
    count: contactCount + directCount,
    contact: contactCount,
    direct: directCount,
  });
});

router.get('/conversations', authRequired, async (req, res) => {
  const result = await db.query(
    `SELECT *
     FROM user_conversations
     WHERE user_low_id = $1 OR user_high_id = $1
     ORDER BY COALESCE(last_message_at, updated_at, created_at) DESC
     LIMIT 100`,
    [req.user.id]
  );

  const conversations = [];
  for (const row of result.rows) {
    const mapped = await mapConversation(row, req.user.id);
    if (mapped.peer) conversations.push(mapped);
  }
  return res.json({ conversations });
});

router.post(
  '/conversations',
  authRequired,
  [
    body('peerUserId').isUUID().withMessage('Peer user is required'),
    body('fundraiserId').optional({ nullable: true }).isUUID(),
    body('fundraiserSlug').optional({ nullable: true }).isString().trim().isLength({ max: 200 }),
    body('campaignId').optional({ nullable: true }).isUUID(),
    body('campaignSlug').optional({ nullable: true }).isString().trim().isLength({ max: 200 }),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        error: errors
          .array()
          .map((e) => e.msg)
          .join(' · '),
      });
    }

    const peerUserId = req.body.peerUserId;
    if (peerUserId === req.user.id) {
      return res.status(400).json({ error: 'You cannot message yourself' });
    }

    const peer = await loadPeer(peerUserId);
    if (!peer) {
      return res.status(404).json({ error: 'User not found' });
    }
    const peerRole = await db.query('SELECT role FROM users WHERE id = $1', [peerUserId]);
    if (isStaffRole(peerRole.rows[0]?.role)) {
      return res.status(400).json({ error: 'Use the Contact page to reach the huluFund team.' });
    }

    let campaignId = req.body.fundraiserId || req.body.campaignId || null;
    const slug = req.body.fundraiserSlug || req.body.campaignSlug;
    if (!campaignId && slug) {
      const camp = await db.query(
        `SELECT id FROM campaigns WHERE slug = $1 AND deleted_at IS NULL LIMIT 1`,
        [slug]
      );
      campaignId = camp.rows[0]?.id || null;
    }

    const row = await getOrCreateConversation(req.user.id, peerUserId, campaignId);
    const conversation = await mapConversation(row, req.user.id);
    return res.status(201).json({ conversation });
  }
);

router.get('/conversations/:id', authRequired, async (req, res) => {
  const result = await db.query(`SELECT * FROM user_conversations WHERE id = $1`, [
    req.params.id,
  ]);
  const row = result.rows[0];
  if (!row) return res.status(404).json({ error: 'Conversation not found' });
  if (row.user_low_id !== req.user.id && row.user_high_id !== req.user.id) {
    return res.status(403).json({ error: 'Not allowed' });
  }

  const conversation = await mapConversation(row, req.user.id);
  const messagesResult = await db.query(
    `SELECT m.id, m.body, m.created_at, m.sender_id,
            u.first_name, u.last_name, u.avatar_url, u.is_verified
     FROM user_messages m
     JOIN users u ON u.id = m.sender_id
     WHERE m.conversation_id = $1
     ORDER BY m.created_at ASC
     LIMIT 500`,
    [row.id]
  );

  const messages = messagesResult.rows.map((m) => ({
    id: m.id,
    body: m.body,
    createdAt: m.created_at,
    senderId: m.sender_id,
    mine: m.sender_id === req.user.id,
    sender: {
      id: m.sender_id,
      firstName: m.first_name,
      lastName: m.last_name,
      avatarUrl: m.avatar_url || null,
      isVerified: Boolean(m.is_verified),
    },
  }));

  return res.json({ conversation, messages });
});

router.post('/conversations/:id/read', authRequired, async (req, res) => {
  const result = await db.query(`SELECT * FROM user_conversations WHERE id = $1`, [
    req.params.id,
  ]);
  const row = result.rows[0];
  if (!row) return res.status(404).json({ error: 'Conversation not found' });
  if (row.user_low_id !== req.user.id && row.user_high_id !== req.user.id) {
    return res.status(403).json({ error: 'Not allowed' });
  }

  if (req.user.id === row.user_low_id) {
    await db.query(
      `UPDATE user_conversations SET low_last_read_at = NOW() WHERE id = $1`,
      [row.id]
    );
  } else {
    await db.query(
      `UPDATE user_conversations SET high_last_read_at = NOW() WHERE id = $1`,
      [row.id]
    );
  }

  return res.json({ ok: true });
});

router.post(
  '/conversations/:id/messages',
  authRequired,
  limits.directMessage,
  [body('body').trim().isLength({ min: 1, max: 5000 }).withMessage('Message is required')],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        error: errors
          .array()
          .map((e) => e.msg)
          .join(' · '),
      });
    }

    const result = await db.query(`SELECT * FROM user_conversations WHERE id = $1`, [
      req.params.id,
    ]);
    const row = result.rows[0];
    if (!row) return res.status(404).json({ error: 'Conversation not found' });
    if (row.user_low_id !== req.user.id && row.user_high_id !== req.user.id) {
      return res.status(403).json({ error: 'Not allowed' });
    }

    const peerId = row.user_low_id === req.user.id ? row.user_high_id : row.user_low_id;
    if (!(await loadPeer(peerId))) {
      return res.status(409).json({ error: 'This member is no longer active on huluFund.' });
    }
    const me = await loadPeer(req.user.id);

    const text = req.body.body.trim();
    const inserted = await db.query(
      `INSERT INTO user_messages (conversation_id, sender_id, body)
       VALUES ($1, $2, $3)
       RETURNING id, body, created_at, sender_id`,
      [row.id, req.user.id, text]
    );

    const preview = text.length > 140 ? `${text.slice(0, 139)}…` : text;
    const isLow = req.user.id === row.user_low_id;
    await db.query(
      `UPDATE user_conversations
       SET last_message_at = $2,
           last_message_preview = $3,
           updated_at = NOW(),
           low_last_read_at = CASE WHEN $4 THEN $2 ELSE low_last_read_at END,
           high_last_read_at = CASE WHEN $4 THEN high_last_read_at ELSE $2 END
       WHERE id = $1`,
      [row.id, inserted.rows[0].created_at, preview, isLow]
    );

    return res.status(201).json({
      message: {
        id: inserted.rows[0].id,
        body: inserted.rows[0].body,
        createdAt: inserted.rows[0].created_at,
        senderId: inserted.rows[0].sender_id,
        mine: true,
        sender: {
          id: req.user.id,
          firstName: req.user.firstName,
          lastName: req.user.lastName,
          avatarUrl: me?.avatarUrl || null,
          isVerified: Boolean(me?.isVerified),
        },
      },
    });
  }
);

module.exports = router;
