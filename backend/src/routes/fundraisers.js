const fs = require('fs');
const path = require('path');
const express = require('express');
const slugify = require('slugify');
const { body, validationResult, query } = require('express-validator');
const db = require('../config/db');
const { authRequired, optionalAuth } = require('../middleware/auth');
const { isStaffRole } = require('../middleware/staff');
const { normalizeMediaItems, isSafeImageUrl } = require('../utils/media');
const { privateUploadDir } = require('../middleware/upload');
const { shortUrlFor } = require('../utils/shortLinks');
const { limits } = require('../middleware/rateLimit');
const {
  parseReceivingAccountsInput,
  mapFundraiserReceivingAccountOwner,
} = require('../utils/receivingAccounts');

const router = express.Router();

/**
 * Replace campaign receiving destinations. Optionally upsert into the user's wallet.
 * @param {import('pg').PoolClient | typeof db} client
 */
async function replaceFundraiserReceivingAccounts(client, campaignId, userId, accounts) {
  await client.query(`DELETE FROM campaign_receiving_accounts WHERE campaign_id = $1`, [
    campaignId,
  ]);
  if (!accounts?.length) return;

  for (const account of accounts) {
    let userAccountId = null;
    let accountNumber = account.accountNumber;

    if (account.userReceivingAccountId) {
      const owned = await client.query(
        `SELECT id, platform, account_number FROM user_receiving_accounts
         WHERE id = $1 AND user_id = $2`,
        [account.userReceivingAccountId, userId]
      );
      if (!owned.rows[0] || owned.rows[0].platform !== account.platform) {
        const err = new Error('Saved receiving account not found');
        err.status = 400;
        throw err;
      }
      userAccountId = owned.rows[0].id;
      if (!accountNumber) accountNumber = owned.rows[0].account_number;
    }

    if (!accountNumber) {
      const err = new Error(`Enter a valid account number for ${account.platform}`);
      err.status = 400;
      throw err;
    }

    if (account.saveToAccount) {
      const upserted = await client.query(
        `INSERT INTO user_receiving_accounts (user_id, platform, account_number)
         VALUES ($1, $2, $3)
         ON CONFLICT (user_id, platform) DO UPDATE
           SET account_number = EXCLUDED.account_number, updated_at = NOW()
         RETURNING id`,
        [userId, account.platform, accountNumber]
      );
      userAccountId = upserted.rows[0].id;
    }

    await client.query(
      `INSERT INTO campaign_receiving_accounts
         (campaign_id, platform, account_number, user_receiving_account_id)
       VALUES ($1, $2, $3, $4)`,
      [campaignId, account.platform, accountNumber, userAccountId]
    );
  }
}

async function loadFundraiserReceivingRows(campaignId) {
  const result = await db.query(
    `SELECT id, platform, account_number, user_receiving_account_id
     FROM campaign_receiving_accounts
     WHERE campaign_id = $1
     ORDER BY platform ASC`,
    [campaignId]
  );
  return result.rows;
}

function attachReceivingAccounts(mapped, rows, { includeMasked = false } = {}) {
  mapped.receivingPlatforms = rows.map((r) => r.platform);
  if (includeMasked) {
    mapped.receivingAccounts = rows.map(mapFundraiserReceivingAccountOwner);
  }
  return mapped;
}

/** Statuses anyone may view or list on the public site. Others are organizer-only. */
const PUBLIC_STATUSES = ['active', 'paused', 'completed', 'closed'];
const MAX_GOAL_AMOUNT = 1_000_000_000;
const MAX_MEDIA_ITEMS = 20;
const ORGANIZER_STATUSES = ['draft', 'active', 'paused', 'hidden', 'completed', 'closed'];

function beneficiaryNameError(type, name) {
  if (['someone_else', 'charity'].includes(type) && !String(name || '').trim()) {
    return type === 'charity'
      ? 'Enter the charity name'
      : 'Enter the name of the person you are raising funds for';
  }
  return null;
}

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

async function loadMappedFundraiser(id) {
  const result = await db.query(
    `SELECT c.*, cat.slug AS category_slug, cat.name_en AS category_name,
            u.first_name AS organizer_first_name, u.last_name AS organizer_last_name,
            u.avatar_url AS organizer_avatar, u.id AS organizer_user_id,
            u.created_at AS organizer_created_at, u.country_code AS organizer_country,
            u.is_verified AS organizer_is_verified
     FROM campaigns c
     LEFT JOIN categories cat ON cat.id = c.category_id
     JOIN users u ON u.id = c.organizer_id
     WHERE c.id = $1`,
    [id]
  );
  return result.rows[0] ? mapFundraiser(result.rows[0]) : null;
}

/** Load a fundraiser for public engagement (comments, shares, donor lists). */
async function findPublicFundraiser(id, userId) {
  const result = await db.query(
    `SELECT id, organizer_id, status, allow_comments, deleted_at FROM campaigns WHERE id = $1`,
    [id]
  );
  const row = result.rows[0];
  if (!row) return null;
  const isOwner = Boolean(userId) && row.organizer_id === userId;
  // Soft-deleted fundraisers are admin-only; never exposed on the public API.
  if (row.deleted_at) return null;
  if (!PUBLIC_STATUSES.includes(row.status) && !isOwner) return null;
  return row;
}

router.get('/categories', async (_req, res) => {
  const result = await db.query(
    `SELECT id, slug, name_en, name_am, name_om, description_en, icon, sort_order
     FROM categories WHERE is_active = TRUE ORDER BY sort_order`
  );
  res.json({
    categories: result.rows.map((c) => ({
      id: c.id,
      slug: c.slug,
      names: { en: c.name_en, am: c.name_am, om: c.name_om },
      description: c.description_en,
      icon: c.icon,
    })),
  });
});

router.get('/mine', authRequired, async (req, res) => {
  const result = await db.query(
    `SELECT c.*, cat.slug AS category_slug, cat.name_en AS category_name,
            u.first_name AS organizer_first_name, u.last_name AS organizer_last_name,
            u.avatar_url AS organizer_avatar
     FROM campaigns c
     LEFT JOIN categories cat ON cat.id = c.category_id
     JOIN users u ON u.id = c.organizer_id
     WHERE c.organizer_id = $1 AND c.deleted_at IS NULL
     ORDER BY c.created_at DESC`,
    [req.user.id]
  );
  const fundraisers = result.rows.map(mapFundraiser);
  if (fundraisers.length) {
    const ids = fundraisers.map((c) => c.id);
    const recv = await db.query(
      `SELECT campaign_id, id, platform, account_number, user_receiving_account_id
       FROM campaign_receiving_accounts
       WHERE campaign_id = ANY($1::uuid[])
       ORDER BY platform ASC`,
      [ids]
    );
    const byCampaign = new Map();
    for (const row of recv.rows) {
      if (!byCampaign.has(row.campaign_id)) byCampaign.set(row.campaign_id, []);
      byCampaign.get(row.campaign_id).push(row);
    }
    for (const fundraiser of fundraisers) {
      attachReceivingAccounts(fundraiser, byCampaign.get(fundraiser.id) || [], {
        includeMasked: true,
      });
    }
  }
  res.json({ fundraisers });
});

router.get(
  '/',
  optionalAuth,
  [
    query('q').optional().isString().isLength({ max: 200 }),
    query('category').optional().isString(),
    query('organizerId').optional().isUUID(),
    query('status').optional().isIn(PUBLIC_STATUSES),
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
  ],
  async (req, res) => {
    if (sendValidationErrors(req, res)) return undefined;
    const page = Number(req.query.page || 1);
    const limit = Number(req.query.limit || 12);
    const offset = (page - 1) * limit;
    const status = req.query.status || 'active';
    const params = [status];
    let where = 'c.status = $1 AND c.deleted_at IS NULL';

    if (req.query.category) {
      params.push(req.query.category);
      where += ` AND cat.slug = $${params.length}`;
    }
    if (req.query.organizerId) {
      params.push(req.query.organizerId);
      where += ` AND c.organizer_id = $${params.length}`;
    }
    if (req.query.q) {
      params.push(`%${req.query.q}%`);
      where += ` AND (c.title ILIKE $${params.length} OR c.story ILIKE $${params.length})`;
    }

    params.push(limit, offset);
    const result = await db.query(
      `SELECT c.*, cat.slug AS category_slug, cat.name_en AS category_name,
              u.first_name AS organizer_first_name, u.last_name AS organizer_last_name,
              u.avatar_url AS organizer_avatar
       FROM campaigns c
       LEFT JOIN categories cat ON cat.id = c.category_id
       JOIN users u ON u.id = c.organizer_id
       WHERE ${where}
       ORDER BY c.published_at DESC NULLS LAST, c.created_at DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );

    const countParams = params.slice(0, -2);
    const count = await db.query(
      `SELECT COUNT(*)::int AS total FROM campaigns c
       LEFT JOIN categories cat ON cat.id = c.category_id
       WHERE ${where}`,
      countParams
    );

    res.json({
      fundraisers: result.rows.map(mapFundraiser),
      pagination: { page, limit, total: count.rows[0].total },
    });
  }
);

router.get('/:slugOrId', optionalAuth, async (req, res) => {
  const key = req.params.slugOrId;
  const result = await db.query(
    `SELECT c.*, cat.slug AS category_slug, cat.name_en AS category_name,
            u.first_name AS organizer_first_name, u.last_name AS organizer_last_name,
            u.avatar_url AS organizer_avatar, u.id AS organizer_user_id,
            u.created_at AS organizer_created_at, u.country_code AS organizer_country,
            u.is_verified AS organizer_is_verified
     FROM campaigns c
     LEFT JOIN categories cat ON cat.id = c.category_id
     JOIN users u ON u.id = c.organizer_id
     WHERE c.slug = $1 OR c.id::text = $1`,
    [key]
  );
  if (!result.rows[0]) {
    return res.status(404).json({ error: 'Fundraiser not found' });
  }

  const campaign = result.rows[0];
  const isOwner = Boolean(req.user?.id) && req.user.id === campaign.organizer_id;

  // Soft-deleted: admin-only (admin-web). Hidden from public users and organizers.
  if (campaign.deleted_at) {
    return res.status(404).json({ error: 'Fundraiser not found' });
  }
  // Non-public statuses: organizer only on the public API (staff use admin-web).
  if (!PUBLIC_STATUSES.includes(campaign.status) && !isOwner) {
    return res.status(404).json({ error: 'Fundraiser not found' });
  }

  const [updates, donations, comments, media, publicDocs, receiving] = await Promise.all([
    db.query(
      `SELECT id, ref, title, body, media_url, created_at, updated_at FROM campaign_updates
       WHERE campaign_id = $1 ORDER BY created_at DESC LIMIT 20`,
      [campaign.id]
    ),
    db.query(
      `SELECT id, ref, amount, tip_amount, currency, is_anonymous, donor_display_name, message, created_at
       FROM donations WHERE campaign_id = $1 AND status = 'succeeded'
       ORDER BY created_at DESC LIMIT 20`,
      [campaign.id]
    ),
    db.query(
      `SELECT cm.id, cm.ref, cm.body, cm.created_at, cm.parent_id, cm.user_id,
              u.first_name, u.last_name, u.avatar_url,
              COALESCE(lk.like_count, 0)::int AS like_count,
              CASE WHEN $2::uuid IS NOT NULL AND me.user_id IS NOT NULL THEN TRUE ELSE FALSE END AS liked_by_me
       FROM comments cm
       LEFT JOIN users u ON u.id = cm.user_id
       LEFT JOIN (
         SELECT comment_id, COUNT(*)::int AS like_count
         FROM comment_likes
         GROUP BY comment_id
       ) lk ON lk.comment_id = cm.id
       LEFT JOIN comment_likes me ON me.comment_id = cm.id AND me.user_id = $2
       WHERE cm.campaign_id = $1 AND cm.is_hidden = FALSE
       ORDER BY cm.created_at ASC
       LIMIT 120`,
      [campaign.id, req.user?.id || null]
    ),
    db.query(
      `SELECT id, media_url, media_type, caption, sort_order
       FROM campaign_media
       WHERE campaign_id = $1
       ORDER BY sort_order ASC, created_at ASC`,
      [campaign.id]
    ),
    db.query(
      `SELECT id, file_name, mime_type, file_size
       FROM campaign_verification_docs
       WHERE campaign_id = $1 AND is_public = TRUE
       ORDER BY sort_order ASC, created_at ASC`,
      [campaign.id]
    ),
    db.query(
      `SELECT id, platform, account_number, user_receiving_account_id
       FROM campaign_receiving_accounts
       WHERE campaign_id = $1
       ORDER BY platform ASC`,
      [campaign.id]
    ),
  ]);

  const mapped = mapFundraiser(campaign);
  mapped.media = mapMediaRows(media.rows, campaign.cover_image_url);
  mapped.documents = publicDocs.rows.map((d) => ({
    id: d.id,
    fileName: d.file_name,
    mimeType: d.mime_type,
    fileSize: d.file_size,
    url: publicDocUrl(campaign.id, d.id),
  }));
  attachReceivingAccounts(mapped, receiving.rows, { includeMasked: isOwner });

  return res.json({
    fundraiser: mapped,
    updates: updates.rows,
    recentDonations: donations.rows.map((d) => ({
      id: d.id,
      ref: d.ref,
      amount: Number(d.amount),
      tipAmount: Number(d.tip_amount),
      currency: d.currency,
      isAnonymous: d.is_anonymous,
      donorName: d.is_anonymous ? 'Anonymous' : d.donor_display_name,
      message: d.message,
      createdAt: d.created_at,
    })),
    comments: nestComments(comments.rows.map((row) => mapCommentRow(row, req.user?.id))),
  });
});

function formatCommentAuthor(firstName, lastName) {
  if (!firstName) return 'Anonymous';
  const initial = lastName?.[0] ? `${lastName[0]}.` : '';
  return [firstName, initial].filter(Boolean).join(' ');
}

function mapCommentRow(c, viewerId) {
  return {
    id: c.id,
    ref: c.ref || null,
    body: c.body,
    createdAt: c.created_at,
    parentId: c.parent_id || null,
    isAnonymous: !c.first_name,
    isMine: Boolean(viewerId) && c.user_id === viewerId,
    author: formatCommentAuthor(c.first_name, c.last_name),
    authorAvatar: c.avatar_url || null,
    authorInitial: (c.first_name?.[0] || 'A').toUpperCase(),
    likeCount: Number(c.like_count) || 0,
    likedByMe: Boolean(c.liked_by_me),
    replies: [],
  };
}

function nestComments(flat) {
  const byId = new Map(flat.map((c) => [c.id, { ...c, replies: [] }]));
  const roots = [];
  for (const comment of byId.values()) {
    if (comment.parentId && byId.has(comment.parentId)) {
      const parent = byId.get(comment.parentId);
      // Keep replies one level deep under the top-level root
      const root =
        parent.parentId && byId.has(parent.parentId) ? byId.get(parent.parentId) : parent;
      root.replies.push(comment);
    } else {
      roots.push(comment);
    }
  }
  roots.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  for (const root of roots) {
    root.replies.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
  }
  return roots;
}

router.post(
  '/',
  authRequired,
  [
    body('title')
      .trim()
      .isLength({ min: 5, max: 150 })
      .withMessage('Title must be between 5 and 150 characters'),
    body('story')
      .trim()
      .isLength({ min: 50, max: 20000 })
      .withMessage('Story must be between 50 and 20,000 characters'),
    body('goalAmount')
      .isFloat({ gt: 0, max: MAX_GOAL_AMOUNT })
      .withMessage('Goal amount must be greater than 0 and at most 1,000,000,000'),
    body('currency')
      .optional({ values: 'falsy' })
      .isIn(['ETB', 'USD', 'etb', 'usd'])
      .withMessage('Currency must be ETB (default) or USD'),
    body('categoryId')
      .optional({ values: 'falsy' })
      .isInt({ gt: 0 })
      .withMessage('Please choose a valid category'),
    body('categoryOther')
      .optional({ values: 'falsy' })
      .isString()
      .trim()
      .isLength({ max: 150 })
      .withMessage('Please describe your reason in 150 characters or less'),
    body('beneficiaryType')
      .optional({ values: 'falsy' })
      .isIn(['self', 'someone_else', 'charity'])
      .withMessage('Beneficiary must be yourself, someone else, or a charity'),
    body('beneficiaryName')
      .optional({ values: 'falsy' })
      .isString()
      .trim()
      .isLength({ max: 150 })
      .withMessage('Beneficiary name must be 150 characters or less'),
    body('summary')
      .optional({ values: 'falsy' })
      .isLength({ max: 280 })
      .withMessage('Summary must be 280 characters or less'),
    body('locationCity')
      .optional({ values: 'falsy' })
      .isString()
      .isLength({ max: 100 })
      .withMessage('City must be 100 characters or less'),
    body('locationCommunity')
      .optional({ values: 'falsy' })
      .isString()
      .isLength({ max: 150 })
      .withMessage('Community must be 150 characters or less'),
    body('locationCountry')
      .optional({ values: 'falsy' })
      .isAlpha()
      .isLength({ min: 2, max: 2 })
      .withMessage('Country must be a 2-letter code (e.g. ET)'),
    body('coverImageUrl')
      .optional({ values: 'falsy' })
      .custom(isSafeImageUrl)
      .withMessage('Upload the cover photo first'),
    body('media').optional().isArray({ max: MAX_MEDIA_ITEMS }),
    body('verificationDocs').optional().isArray({ max: 10 }),
    body('verificationDocs.*.url').optional().isString(),
    body('verificationDocs.*.fileName').optional().isString(),
    body('verificationDocs.*.mimeType').optional().isString(),
    body('verificationDocs.*.fileSize').optional().isInt({ min: 0 }),
    body('verificationDocs.*.isPublic').optional().isBoolean(),
    body('publish').optional({ values: 'falsy' }).isBoolean().withMessage('Publish must be true or false'),
    body('receivingAccounts').optional().isArray({ max: 10 }),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      const details = errors.array().map((e) => ({
        field: e.path,
        message: e.msg,
        value: e.value,
      }));
      return res.status(400).json({
        error: details.map((d) => `${d.field}: ${d.message}`).join(' · '),
        errors: details,
      });
    }

    const {
      title,
      story,
      goalAmount,
      currency = 'ETB',
      categoryId,
      categoryOther,
      beneficiaryType = 'self',
      beneficiaryName,
      summary,
      locationCity,
      locationCommunity,
      locationCountry = 'ET',
      coverImageUrl,
      media: mediaInput,
      youtubeUrl,
      verificationDocs: verificationDocsInput,
      publish = false,
      receivingAccounts: receivingAccountsInput,
    } = req.body;

    const beneficiaryError = beneficiaryNameError(beneficiaryType, beneficiaryName);
    if (beneficiaryError) {
      return res.status(400).json({
        error: beneficiaryError,
        errors: [{ field: 'beneficiaryName', message: beneficiaryError }],
      });
    }

    const parsedReceiving = parseReceivingAccountsInput(receivingAccountsInput, {
      required: Boolean(publish),
    });
    if (!parsedReceiving.ok) {
      return res.status(400).json({
        error: parsedReceiving.error,
        errors: [{ field: parsedReceiving.field || 'receivingAccounts', message: parsedReceiving.error }],
      });
    }

    let categoryOtherText = String(categoryOther || '').trim() || null;
    if (categoryId) {
      const cat = await db.query(`SELECT slug FROM categories WHERE id = $1 AND is_active = TRUE`, [
        categoryId,
      ]);
      if (!cat.rows[0]) {
        return res.status(400).json({
          error: 'Please choose a valid category',
          errors: [{ field: 'categoryId', message: 'Please choose a valid category' }],
        });
      }
      if (cat.rows[0].slug === 'other') {
        if (!categoryOtherText || categoryOtherText.length < 2) {
          return res.status(400).json({
            error: 'Please describe why you are fundraising.',
            errors: [{ field: 'categoryOther', message: 'Please describe why you are fundraising.' }],
          });
        }
      } else {
        categoryOtherText = null;
      }
    } else {
      categoryOtherText = null;
    }

    const mediaItems = normalizeMediaItems(
      [
        ...(Array.isArray(mediaInput) ? mediaInput : []),
        ...(youtubeUrl ? [{ type: 'youtube', url: youtubeUrl }] : []),
      ],
      coverImageUrl
    ).slice(0, MAX_MEDIA_ITEMS);
    const primaryCover =
      mediaItems.find((m) => m.type === 'image')?.url || coverImageUrl || null;
    const verificationDocs = normalizeVerificationDocs(verificationDocsInput, req.user.id);

    const baseSlug = slugify(title, { lower: true, strict: true }).slice(0, 140);
    const slug = `${baseSlug}-${Date.now().toString(36)}`;
    // Documents never gate publishing: they only feed the staff verification queue.
    const status = publish ? 'active' : 'draft';
    const publishedAt =
      status === 'active' ? new Date() : null;

    // The fundraiser and everything attached to it are created together or not at all.
    const client = await db.pool.connect();
    let result;
    try {
      await client.query('BEGIN');
      result = await client.query(
        `INSERT INTO campaigns (
           organizer_id, category_id, category_other, title, slug, story, summary, goal_amount, currency,
           cover_image_url, status, beneficiary_type, beneficiary_name, location_city,
           location_community, location_country, published_at
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
         RETURNING *`,
        [
          req.user.id,
          categoryId || null,
          categoryOtherText,
          title,
          slug,
          story,
          summary || null,
          goalAmount,
          currency.toUpperCase(),
          primaryCover,
          status,
          beneficiaryType,
          beneficiaryType === 'self' ? null : String(beneficiaryName).trim(),
          locationCity || null,
          locationCommunity?.trim() || null,
          locationCountry.toUpperCase(),
          publishedAt,
        ]
      );
      await insertFundraiserMedia(client, result.rows[0].id, mediaItems);
      await insertVerificationDocs(client, result.rows[0].id, verificationDocs);
      if (parsedReceiving.accounts?.length) {
        await replaceFundraiserReceivingAccounts(
          client,
          result.rows[0].id,
          req.user.id,
          parsedReceiving.accounts
        );
      }
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      if (err.status === 400) {
        return res.status(400).json({
          error: err.message,
          errors: [{ field: 'receivingAccounts', message: err.message }],
        });
      }
      throw err;
    } finally {
      client.release();
    }

    const created = mapFundraiser(result.rows[0]);
    created.media = mediaItems.map((m, index) => ({
      id: `${index}`,
      type: m.type,
      url: m.url,
      caption: m.caption,
      sortOrder: index,
    }));
    // Never expose verification docs on public campaign payloads
    created.verificationDocCount = verificationDocs.length;
    const receivingRows = await loadFundraiserReceivingRows(result.rows[0].id);
    attachReceivingAccounts(created, receivingRows, { includeMasked: true });

    return res.status(201).json({ fundraiser: created });
  }
);

const ORGANIZER_STATUS_TRANSITIONS = {
  draft: ['active', 'hidden'],
  hidden: ['draft', 'active'],
  active: ['paused', 'hidden', 'completed', 'closed'],
  paused: ['active', 'hidden', 'completed', 'closed'],
  closed: ['active', 'paused', 'completed'],
  completed: ['active', 'paused', 'closed'],
};

router.patch(
  '/:id',
  authRequired,
  [
    body('title')
      .optional()
      .trim()
      .isLength({ min: 5, max: 150 })
      .withMessage('Title must be between 5 and 150 characters'),
    body('story')
      .optional()
      .trim()
      .isLength({ min: 50, max: 20000 })
      .withMessage('Story must be between 50 and 20,000 characters'),
    body('summary')
      .optional({ nullable: true })
      .isLength({ max: 280 })
      .withMessage('Summary must be 280 characters or less'),
    body('goalAmount')
      .optional()
      .isFloat({ gt: 0, max: MAX_GOAL_AMOUNT })
      .withMessage('Goal amount must be greater than 0 and at most 1,000,000,000'),
    body('coverImageUrl')
      .optional({ values: 'falsy' })
      .custom(isSafeImageUrl)
      .withMessage('Upload the cover photo first'),
    body('categoryId').optional().isInt({ gt: 0 }).withMessage('Please choose a valid category'),
    body('categoryOther')
      .optional({ nullable: true })
      .isString()
      .trim()
      .isLength({ max: 150 })
      .withMessage('Please describe your reason in 150 characters or less'),
    body('beneficiaryType')
      .optional()
      .isIn(['self', 'someone_else', 'charity'])
      .withMessage('Beneficiary must be yourself, someone else, or a charity'),
    body('beneficiaryName')
      .optional({ nullable: true })
      .isString()
      .trim()
      .isLength({ max: 150 })
      .withMessage('Beneficiary name must be 150 characters or less'),
    body('locationCity')
      .optional({ nullable: true })
      .isString()
      .trim()
      .isLength({ max: 100 })
      .withMessage('City must be 100 characters or less'),
    body('locationCommunity')
      .optional({ nullable: true })
      .isString()
      .trim()
      .isLength({ max: 150 })
      .withMessage('Community must be 150 characters or less'),
    body('allowComments').optional().isBoolean(),
    body('media').optional().isArray({ max: MAX_MEDIA_ITEMS }),
    body('status').optional().isIn(ORGANIZER_STATUSES).withMessage('Invalid status'),
    body('receivingAccounts').optional().isArray({ max: 10 }),
  ],
  async (req, res) => {
    if (sendValidationErrors(req, res)) return undefined;
    const existing = await db.query('SELECT * FROM campaigns WHERE id = $1', [req.params.id]);
    const c = existing.rows[0];
    if (!c) return res.status(404).json({ error: 'Fundraiser not found' });
    if (c.organizer_id !== req.user.id) {
      return res.status(403).json({ error: 'Only the organizer can edit this fundraiser' });
    }
    if (c.deleted_at) {
      return res.status(403).json({ error: 'This fundraiser has been deleted' });
    }
    if (['under_review', 'removed'].includes(c.status)) {
      return res.status(403).json({ error: 'This fundraiser cannot be edited in its current status' });
    }

    const b = req.body;
    const parsedReceiving =
      b.receivingAccounts === undefined
        ? { ok: true, accounts: null }
        : parseReceivingAccountsInput(b.receivingAccounts, { required: false });
    if (!parsedReceiving.ok) {
      return res.status(400).json({
        error: parsedReceiving.error,
        errors: [{ field: parsedReceiving.field || 'receivingAccounts', message: parsedReceiving.error }],
      });
    }
    const next = {
      title: b.title ?? c.title,
      story: b.story ?? c.story,
      summary: b.summary === undefined ? c.summary : String(b.summary || '').trim() || null,
      goalAmount: b.goalAmount ?? c.goal_amount,
      status: b.status ?? c.status,
      categoryId: b.categoryId ?? c.category_id,
      categoryOther: b.categoryOther === undefined ? c.category_other : b.categoryOther || null,
      beneficiaryType: b.beneficiaryType ?? c.beneficiary_type,
      beneficiaryName:
        b.beneficiaryName === undefined ? c.beneficiary_name : b.beneficiaryName || null,
      locationCity: b.locationCity === undefined ? c.location_city : b.locationCity || null,
      locationCommunity:
        b.locationCommunity === undefined ? c.location_community : b.locationCommunity || null,
      allowComments: b.allowComments ?? c.allow_comments,
    };

    if (next.status !== c.status) {
      if (c.closed_by_staff) {
        return res.status(403).json({
          error: 'This fundraiser was closed by huluFund. Contact support to reopen it.',
        });
      }
      const allowed = ORGANIZER_STATUS_TRANSITIONS[c.status] || [];
      if (!allowed.includes(next.status)) {
        return res
          .status(400)
          .json({ error: `Cannot change status from ${c.status} to ${next.status}` });
      }
    }

    // Publishing / going active requires at least one receiving destination.
    if (next.status === 'active') {
      const existingRecv =
        parsedReceiving.accounts !== null
          ? parsedReceiving.accounts
          : await loadFundraiserReceivingRows(c.id);
      if (!existingRecv.length) {
        return res.status(400).json({
          error: 'Add at least one receiving account so supporters can donate',
          errors: [
            {
              field: 'receivingAccounts',
              message: 'Add at least one receiving account so supporters can donate',
            },
          ],
        });
      }
    }

    if (Number(next.goalAmount) < Number(c.amount_raised) && b.goalAmount !== undefined) {
      return res.status(400).json({
        error: 'The goal cannot be lower than the amount already raised',
        errors: [{ field: 'goalAmount', message: 'The goal cannot be lower than the amount already raised' }],
      });
    }

    if (next.beneficiaryType === 'self') next.beneficiaryName = null;
    const beneficiaryError = beneficiaryNameError(next.beneficiaryType, next.beneficiaryName);
    if (beneficiaryError) {
      return res.status(400).json({
        error: beneficiaryError,
        errors: [{ field: 'beneficiaryName', message: beneficiaryError }],
      });
    }

    if (next.categoryId) {
      const cat = await db.query(
        `SELECT slug FROM categories WHERE id = $1 AND (is_active = TRUE OR id = $2)`,
        [next.categoryId, c.category_id]
      );
      if (!cat.rows[0]) return res.status(400).json({ error: 'Please choose a valid category' });
      if (cat.rows[0].slug !== 'other') next.categoryOther = null;
      else if (String(next.categoryOther || '').trim().length < 2) {
        return res.status(400).json({
          error: 'Please describe why you are fundraising.',
          errors: [{ field: 'categoryOther', message: 'Please describe why you are fundraising.' }],
        });
      }
    }

    let mediaItems = null;
    if (Array.isArray(b.media)) {
      mediaItems = normalizeMediaItems(b.media).slice(0, MAX_MEDIA_ITEMS);
    }
    const coverImageUrl = mediaItems
      ? mediaItems.find((m) => m.type === 'image')?.url || null
      : b.coverImageUrl === undefined
        ? c.cover_image_url
        : b.coverImageUrl || null;

    let mediaChanged = false;
    if (mediaItems && c.is_verified) {
      const current = await db.query(
        `SELECT media_url, media_type, caption FROM campaign_media
         WHERE campaign_id = $1 ORDER BY sort_order, created_at`,
        [c.id]
      );
      const key = (rows) => JSON.stringify(rows.map((m) => [m.url, m.type, m.caption || null]));
      mediaChanged =
        key(mediaItems) !==
        key(current.rows.map((m) => ({ url: m.media_url, type: m.media_type, caption: m.caption })));
    }
    // Any change to what supporters read or see removes the verified badge until staff re-verify.
    const contentChanged =
      mediaChanged ||
      coverImageUrl !== c.cover_image_url ||
      next.title !== c.title ||
      next.story !== c.story ||
      (next.summary || null) !== (c.summary || null) ||
      Number(next.goalAmount) !== Number(c.goal_amount) ||
      Number(next.categoryId || 0) !== Number(c.category_id || 0) ||
      (next.categoryOther || null) !== (c.category_other || null) ||
      next.beneficiaryType !== c.beneficiary_type ||
      (next.beneficiaryName || null) !== (c.beneficiary_name || null) ||
      (next.locationCity || null) !== (c.location_city || null) ||
      (next.locationCommunity || null) !== (c.location_community || null);

    const client = await db.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `UPDATE campaigns SET
           title = $1, story = $2, summary = $3, goal_amount = $4, cover_image_url = $5,
           status = $6::campaign_status, category_id = $7, category_other = $8,
           beneficiary_type = $9, beneficiary_name = $10,
           location_city = $11, location_community = $12, allow_comments = $13,
           is_verified = CASE WHEN $16::boolean THEN FALSE ELSE is_verified END,
           updated_by = $15,
           published_at = CASE WHEN $6::campaign_status = 'active' AND published_at IS NULL THEN NOW() ELSE published_at END
         WHERE id = $14`,
        [
          next.title,
          next.story,
          next.summary,
          next.goalAmount,
          coverImageUrl,
          next.status,
          next.categoryId || null,
          next.categoryOther,
          next.beneficiaryType,
          next.beneficiaryName,
          next.locationCity,
          next.locationCommunity,
          next.allowComments,
          c.id,
          req.user.id,
          contentChanged,
        ]
      );
      if (mediaItems) {
        await client.query(`DELETE FROM campaign_media WHERE campaign_id = $1`, [c.id]);
        for (let i = 0; i < mediaItems.length; i += 1) {
          const item = mediaItems[i];
          await client.query(
            `INSERT INTO campaign_media (campaign_id, media_url, media_type, caption, sort_order)
             VALUES ($1, $2, $3, $4, $5)`,
            [c.id, item.url, item.type, item.caption, i]
          );
        }
      }
      if (parsedReceiving.accounts !== null) {
        await replaceFundraiserReceivingAccounts(
          client,
          c.id,
          req.user.id,
          parsedReceiving.accounts
        );
      }
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      if (err.status === 400) {
        return res.status(400).json({
          error: err.message,
          errors: [{ field: 'receivingAccounts', message: err.message }],
        });
      }
      throw err;
    } finally {
      client.release();
    }

    const fundraiser = await loadMappedFundraiser(c.id);
    const media = await db.query(
      `SELECT id, media_url, media_type, caption, sort_order FROM campaign_media
       WHERE campaign_id = $1 ORDER BY sort_order ASC, created_at ASC`,
      [c.id]
    );
    fundraiser.media = mapMediaRows(media.rows, fundraiser.coverImageUrl);
    const receivingRows = await loadFundraiserReceivingRows(c.id);
    attachReceivingAccounts(fundraiser, receivingRows, { includeMasked: true });
    return res.json({ fundraiser });
  }
);

router.delete('/:id', authRequired, async (req, res) => {
  const existing = await db.query('SELECT * FROM campaigns WHERE id = $1', [req.params.id]);
  if (!existing.rows[0]) return res.status(404).json({ error: 'Fundraiser not found' });

  const c = existing.rows[0];
  const isStaff = isStaffRole(req.user.role);
  if (c.organizer_id !== req.user.id && !isStaff) {
    return res.status(403).json({ error: 'Not allowed' });
  }
  if (c.deleted_at) {
    return res.json({ fundraiser: await loadMappedFundraiser(c.id) });
  }
  if (!isStaff && c.status === 'under_review') {
    return res.status(403).json({
      error: 'This fundraiser is under review and cannot be deleted right now',
    });
  }

  const result = await db.query(
    `UPDATE campaigns SET
       deleted_at = NOW(),
       deleted_by = $2,
       updated_by = $2,
       updated_at = NOW()
     WHERE id = $1
     RETURNING *`,
    [req.params.id, req.user.id]
  );
  return res.json({ fundraiser: await loadMappedFundraiser(result.rows[0].id) });
});

router.post('/:id/restore', authRequired, async (req, res) => {
  // Soft-delete restore is staff-only; organizers cannot undelete from the public app.
  if (!isStaffRole(req.user.role)) {
    return res.status(403).json({ error: 'Not allowed' });
  }

  const existing = await db.query('SELECT * FROM campaigns WHERE id = $1', [req.params.id]);
  if (!existing.rows[0]) return res.status(404).json({ error: 'Fundraiser not found' });

  const c = existing.rows[0];
  if (!c.deleted_at) {
    return res.json({ fundraiser: await loadMappedFundraiser(c.id) });
  }

  const result = await db.query(
    `UPDATE campaigns SET
       deleted_at = NULL,
       deleted_by = NULL,
       updated_by = $2,
       updated_at = NOW()
     WHERE id = $1
     RETURNING *`,
    [req.params.id, req.user.id]
  );
  return res.json({ fundraiser: await loadMappedFundraiser(result.rows[0].id) });
});

router.post(
  '/:id/updates',
  authRequired,
  [
    body('title')
      .trim()
      .isLength({ min: 1, max: 200 })
      .withMessage('Update title is required (200 characters max)'),
    body('body').trim().isLength({ min: 1, max: 10000 }).withMessage('Update text is required'),
    body('mediaUrl')
      .optional({ values: 'falsy' })
      .custom(isSafeImageUrl)
      .withMessage('Upload the photo first'),
  ],
  async (req, res) => {
    if (sendValidationErrors(req, res)) return undefined;
    const campaign = await db.query(
      'SELECT organizer_id, status, deleted_at FROM campaigns WHERE id = $1',
      [req.params.id]
    );
    if (!campaign.rows[0]) return res.status(404).json({ error: 'Fundraiser not found' });
    if (campaign.rows[0].organizer_id !== req.user.id) {
      return res.status(403).json({ error: 'Only the organizer can post updates' });
    }
    if (campaign.rows[0].deleted_at || ['under_review', 'removed'].includes(campaign.rows[0].status)) {
      return res.status(403).json({ error: 'Updates cannot be posted in the current status' });
    }

    const result = await db.query(
      `INSERT INTO campaign_updates (campaign_id, author_id, title, body, media_url)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [req.params.id, req.user.id, req.body.title, req.body.body, req.body.mediaUrl || null]
    );
    return res.status(201).json({ update: result.rows[0] });
  }
);

/** Organizer-owned fundraiser that is still editable (not deleted, under review, or removed). */
async function loadEditableOwnFundraiser(req, res) {
  const result = await db.query(
    'SELECT id, organizer_id, status, deleted_at FROM campaigns WHERE id = $1',
    [req.params.id]
  );
  const campaign = result.rows[0];
  if (!campaign) {
    res.status(404).json({ error: 'Fundraiser not found' });
    return null;
  }
  if (campaign.organizer_id !== req.user.id) {
    res.status(403).json({ error: 'Only the organizer can manage this fundraiser' });
    return null;
  }
  if (campaign.deleted_at || ['under_review', 'removed'].includes(campaign.status)) {
    res.status(403).json({ error: 'This fundraiser cannot be changed in its current status' });
    return null;
  }
  return campaign;
}

router.patch(
  '/:id/updates/:updateId',
  authRequired,
  [
    body('title')
      .optional()
      .trim()
      .isLength({ min: 1, max: 200 })
      .withMessage('Update title is required (200 characters max)'),
    body('body')
      .optional()
      .trim()
      .isLength({ min: 1, max: 10000 })
      .withMessage('Update text is required'),
  ],
  async (req, res) => {
    if (sendValidationErrors(req, res)) return undefined;
    if (!(await loadEditableOwnFundraiser(req, res))) return undefined;
    const result = await db.query(
      `UPDATE campaign_updates SET
         title = COALESCE($1, title),
         body = COALESCE($2, body)
       WHERE id = $3 AND campaign_id = $4
       RETURNING *`,
      [req.body.title ?? null, req.body.body ?? null, req.params.updateId, req.params.id]
    );
    if (!result.rows[0]) return res.status(404).json({ error: 'Update not found' });
    return res.json({ update: result.rows[0] });
  }
);

router.delete('/:id/updates/:updateId', authRequired, async (req, res) => {
  if (!(await loadEditableOwnFundraiser(req, res))) return undefined;
  const result = await db.query(
    `DELETE FROM campaign_updates WHERE id = $1 AND campaign_id = $2 RETURNING id`,
    [req.params.updateId, req.params.id]
  );
  if (!result.rows[0]) return res.status(404).json({ error: 'Update not found' });
  return res.json({ ok: true });
});

/*
 * Supporting documents never gate publishing. Each is private (organizer + huluFund staff)
 * unless the organizer marks it public, which lists it on the fundraiser page.
 */

function mapVerificationDoc(row) {
  return {
    id: row.id,
    url: row.file_url,
    fileName: row.file_name,
    mimeType: row.mime_type,
    fileSize: row.file_size,
    isPublic: row.is_public,
    createdAt: row.created_at,
  };
}

router.get('/:id/verification-docs', authRequired, async (req, res) => {
  const campaign = await db.query('SELECT organizer_id FROM campaigns WHERE id = $1', [
    req.params.id,
  ]);
  if (!campaign.rows[0]) return res.status(404).json({ error: 'Fundraiser not found' });
  if (campaign.rows[0].organizer_id !== req.user.id) {
    return res.status(403).json({ error: 'Only the organizer can view these documents' });
  }
  const docs = await db.query(
    `SELECT * FROM campaign_verification_docs WHERE campaign_id = $1
     ORDER BY sort_order ASC, created_at ASC`,
    [req.params.id]
  );
  return res.json({ docs: docs.rows.map(mapVerificationDoc) });
});

router.post(
  '/:id/verification-docs',
  authRequired,
  [
    body('docs').isArray({ min: 1, max: 10 }).withMessage('Attach at least one document'),
    body('docs.*.url').isString(),
  ],
  async (req, res) => {
    if (sendValidationErrors(req, res)) return undefined;
    if (!(await loadEditableOwnFundraiser(req, res))) return undefined;

    const docs = normalizeVerificationDocs(req.body.docs, req.user.id);
    if (!docs.length) {
      return res.status(400).json({ error: 'Upload the documents first, then attach them' });
    }
    const count = await db.query(
      `SELECT COUNT(*)::int AS n, COALESCE(MAX(sort_order), -1)::int AS last
       FROM campaign_verification_docs WHERE campaign_id = $1`,
      [req.params.id]
    );
    const { n, last } = count.rows[0];
    if (n + docs.length > 10) {
      return res.status(400).json({ error: 'A fundraiser can have up to 10 verification documents' });
    }
    await insertVerificationDocs(db, req.params.id, docs, last + 1);
    const all = await db.query(
      `SELECT * FROM campaign_verification_docs WHERE campaign_id = $1
       ORDER BY sort_order ASC, created_at ASC`,
      [req.params.id]
    );
    return res.status(201).json({ docs: all.rows.map(mapVerificationDoc) });
  }
);

router.patch(
  '/:id/verification-docs/:docId',
  authRequired,
  [body('isPublic').isBoolean().withMessage('Choose who can see this document')],
  async (req, res) => {
    if (sendValidationErrors(req, res)) return undefined;
    if (!(await loadEditableOwnFundraiser(req, res))) return undefined;
    const result = await db.query(
      `UPDATE campaign_verification_docs SET is_public = $1
       WHERE id = $2 AND campaign_id = $3 RETURNING *`,
      [req.body.isPublic, req.params.docId, req.params.id]
    );
    if (!result.rows[0]) return res.status(404).json({ error: 'Document not found' });
    return res.json({ doc: mapVerificationDoc(result.rows[0]) });
  }
);

router.get('/:id/documents/:docId', async (req, res) => {
  const result = await db.query(
    `SELECT d.file_url, d.file_name
     FROM campaign_verification_docs d
     JOIN campaigns c ON c.id = d.campaign_id
     WHERE d.id::text = $1 AND c.id::text = $2 AND d.is_public = TRUE
       AND c.deleted_at IS NULL AND c.status = ANY($3::campaign_status[])`,
    [req.params.docId, req.params.id, PUBLIC_STATUSES]
  );
  const doc = result.rows[0];
  if (!doc) return res.status(404).json({ error: 'Document not found' });
  const filePath = path.join(privateUploadDir, path.basename(doc.file_url));
  if (!fs.existsSync(filePath)) return res.status(404).json({ error: 'Document not found' });
  const safeName = String(doc.file_name || 'document').replace(/[^\w.\- ]/g, '_') || 'document';
  return res.sendFile(filePath, {
    headers: {
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Disposition': `inline; filename="${safeName}"`,
    },
  });
});

router.delete('/:id/verification-docs/:docId', authRequired, async (req, res) => {
  if (!(await loadEditableOwnFundraiser(req, res))) return undefined;
  const result = await db.query(
    `DELETE FROM campaign_verification_docs WHERE id = $1 AND campaign_id = $2 RETURNING id`,
    [req.params.docId, req.params.id]
  );
  if (!result.rows[0]) return res.status(404).json({ error: 'Document not found' });
  return res.json({ ok: true });
});

router.post(
  '/:id/comments',
  limits.comment,
  optionalAuth,
  [
    body('body').trim().isLength({ min: 1, max: 2000 }).withMessage('Comment cannot be empty'),
    body('parentId').optional({ nullable: true }).isUUID().withMessage('Invalid parent comment'),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ error: errors.array()[0].msg, errors: errors.array() });
    }

    const campaign = await findPublicFundraiser(req.params.id, req.user?.id);
    if (!campaign || campaign.deleted_at || !PUBLIC_STATUSES.includes(campaign.status)) {
      return res.status(404).json({ error: 'Fundraiser not found' });
    }
    if (!campaign.allow_comments) {
      return res.status(403).json({ error: 'Comments are disabled' });
    }

    let parentId = req.body.parentId || null;
    if (parentId) {
      const parent = await db.query(
        `SELECT id, parent_id FROM comments
         WHERE id = $1 AND campaign_id = $2 AND is_hidden = FALSE`,
        [parentId, req.params.id]
      );
      if (!parent.rows[0]) return res.status(404).json({ error: 'Parent comment not found' });
      // Collapse to top-level so nesting stays one level deep
      parentId = parent.rows[0].parent_id || parent.rows[0].id;
    }

    const userId = req.user?.id || null;
    const result = await db.query(
      `INSERT INTO comments (campaign_id, user_id, body, parent_id)
       VALUES ($1, $2, $3, $4)
       RETURNING id, body, created_at, parent_id, user_id`,
      [req.params.id, userId, req.body.body, parentId]
    );
    const row = result.rows[0];

    let author = 'Anonymous';
    let authorAvatar = null;
    let authorInitial = 'A';
    if (userId) {
      const profile = await db.query(
        `SELECT first_name, last_name, avatar_url FROM users WHERE id = $1`,
        [userId]
      );
      const u = profile.rows[0];
      if (u) {
        author = formatCommentAuthor(u.first_name, u.last_name);
        authorAvatar = u.avatar_url || null;
        authorInitial = (u.first_name?.[0] || 'A').toUpperCase();
      }
    }

    return res.status(201).json({
      comment: {
        id: row.id,
        body: row.body,
        createdAt: row.created_at,
        parentId: row.parent_id || null,
        isAnonymous: author === 'Anonymous',
        isMine: Boolean(userId),
        author,
        authorAvatar,
        authorInitial,
        likeCount: 0,
        likedByMe: false,
        replies: [],
      },
    });
  }
);

router.post('/:id/comments/:commentId/like', authRequired, async (req, res) => {
  if (!(await findPublicFundraiser(req.params.id, req.user.id))) {
    return res.status(404).json({ error: 'Fundraiser not found' });
  }
  const comment = await db.query(
    `SELECT id FROM comments
     WHERE id = $1 AND campaign_id = $2 AND is_hidden = FALSE`,
    [req.params.commentId, req.params.id]
  );
  if (!comment.rows[0]) return res.status(404).json({ error: 'Comment not found' });

  const existing = await db.query(
    `SELECT 1 FROM comment_likes WHERE comment_id = $1 AND user_id = $2`,
    [req.params.commentId, req.user.id]
  );

  let liked;
  if (existing.rows[0]) {
    await db.query(`DELETE FROM comment_likes WHERE comment_id = $1 AND user_id = $2`, [
      req.params.commentId,
      req.user.id,
    ]);
    liked = false;
  } else {
    await db.query(`INSERT INTO comment_likes (comment_id, user_id) VALUES ($1, $2)`, [
      req.params.commentId,
      req.user.id,
    ]);
    liked = true;
  }

  const count = await db.query(
    `SELECT COUNT(*)::int AS like_count FROM comment_likes WHERE comment_id = $1`,
    [req.params.commentId]
  );

  return res.json({
    liked,
    likeCount: count.rows[0]?.like_count || 0,
  });
});

const CAMPAIGN_REPORT_REASONS = [
  'fraud',
  'misleading',
  'inappropriate',
  'hate',
  'spam',
  'illegal',
  'other',
];
const COMMENT_REPORT_REASONS = [
  'harassment',
  'hate',
  'spam',
  'inappropriate',
  'misinformation',
  'other',
];

router.post(
  '/:id/report',
  limits.report,
  authRequired,
  [
    body('reason').isIn(CAMPAIGN_REPORT_REASONS),
    body('details').optional({ nullable: true }).isString().isLength({ max: 2000 }),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ error: 'Invalid report', errors: errors.array() });
    }

    const { reason } = req.body;
    const details = String(req.body.details || '').trim();
    if (reason === 'other' && details.length < 10) {
      return res.status(400).json({
        error: 'Please describe the issue (at least 10 characters).',
      });
    }

    const campaign = await db.query(
      `SELECT id, status, organizer_id FROM campaigns
       WHERE id = $1
         AND deleted_at IS NULL
         AND status IN ('active', 'paused', 'closed', 'completed', 'under_review')`,
      [req.params.id]
    );
    if (!campaign.rows[0]) return res.status(404).json({ error: 'Fundraiser not found' });
    if (campaign.rows[0].organizer_id === req.user.id) {
      return res.status(400).json({ error: 'You cannot report your own fundraiser.' });
    }

    try {
      const result = await db.query(
        `INSERT INTO content_reports
           (target_type, campaign_id, reporter_id, reason, details)
         VALUES ('fundraiser', $1, $2, $3, $4)
         RETURNING id, ref, created_at`,
        [req.params.id, req.user.id, reason, reason === 'other' ? details : details || null]
      );

      const REPORT_REVIEW_THRESHOLD = 15;
      if (['active', 'paused', 'closed', 'completed'].includes(campaign.rows[0].status)) {
        const reportCount = await db.query(
          `SELECT COUNT(DISTINCT reporter_id)::int AS total
           FROM content_reports
           WHERE campaign_id = $1
             AND target_type = 'fundraiser'
             AND reporter_id IS NOT NULL`,
          [req.params.id]
        );
        if (reportCount.rows[0].total >= REPORT_REVIEW_THRESHOLD) {
          await db.query(
            `UPDATE campaigns SET status = 'under_review', updated_at = NOW()
             WHERE id = $1 AND status IN ('active', 'paused', 'closed', 'completed')`,
            [req.params.id]
          );
        }
      }

      return res.status(201).json({ ok: true, report: result.rows[0] });
    } catch (err) {
      if (err.code === '23505') {
        return res.status(409).json({ error: 'You already reported this fundraiser.' });
      }
      throw err;
    }
  }
);

router.post(
  '/:id/comments/:commentId/report',
  limits.report,
  authRequired,
  [
    body('reason').isIn(COMMENT_REPORT_REASONS),
    body('details').optional({ nullable: true }).isString().isLength({ max: 2000 }),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ error: 'Invalid report', errors: errors.array() });
    }

    const { reason } = req.body;
    const details = String(req.body.details || '').trim();
    if (reason === 'other' && details.length < 10) {
      return res.status(400).json({
        error: 'Please describe the issue (at least 10 characters).',
      });
    }

    if (!(await findPublicFundraiser(req.params.id, req.user.id))) {
      return res.status(404).json({ error: 'Fundraiser not found' });
    }
    const comment = await db.query(
      `SELECT id, campaign_id, user_id FROM comments
       WHERE id = $1 AND campaign_id = $2 AND is_hidden = FALSE`,
      [req.params.commentId, req.params.id]
    );
    if (!comment.rows[0]) return res.status(404).json({ error: 'Comment not found' });
    if (comment.rows[0].user_id === req.user.id) {
      return res.status(400).json({ error: 'You cannot report your own comment.' });
    }

    try {
      const result = await db.query(
        `INSERT INTO content_reports
           (target_type, campaign_id, comment_id, reporter_id, reason, details)
         VALUES ('comment', $1, $2, $3, $4, $5)
         RETURNING id, ref, created_at`,
        [
          req.params.id,
          req.params.commentId,
          req.user.id,
          reason,
          reason === 'other' ? details : details || null,
        ]
      );
      return res.status(201).json({ ok: true, report: result.rows[0] });
    } catch (err) {
      if (err.code === '23505') {
        return res.status(409).json({ error: 'You already reported this comment.' });
      }
      throw err;
    }
  }
);

router.post('/:id/share', optionalAuth, async (req, res) => {
  const channel = String(req.body?.channel || 'link').trim().slice(0, 40) || 'link';
  if (!(await findPublicFundraiser(req.params.id, req.user?.id))) {
    return res.status(404).json({ error: 'Fundraiser not found' });
  }
  await db.query(
    `INSERT INTO shares (campaign_id, user_id, channel) VALUES ($1, $2, $3)`,
    [req.params.id, req.user?.id || null, channel]
  );
  return res.json({ ok: true });
});

router.get('/:id/donations', optionalAuth, async (req, res) => {
  if (!(await findPublicFundraiser(req.params.id, req.user?.id))) {
    return res.status(404).json({ error: 'Fundraiser not found' });
  }
  const sort = req.query.sort === 'top' ? 'top' : 'all';
  const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 100);
  const orderBy = sort === 'top' ? 'amount DESC, created_at DESC' : 'created_at DESC';

  const result = await db.query(
    `SELECT id, ref, amount, tip_amount, currency, is_anonymous, donor_display_name, message, created_at
     FROM donations
     WHERE campaign_id = $1 AND status = 'succeeded'
     ORDER BY ${orderBy}
     LIMIT $2`,
    [req.params.id, limit]
  );

  return res.json({
    donations: result.rows.map((d) => ({
      id: d.id,
      amount: Number(d.amount),
      tipAmount: Number(d.tip_amount),
      currency: d.currency,
      isAnonymous: d.is_anonymous,
      donorName: d.is_anonymous ? 'Anonymous' : d.donor_display_name,
      message: d.message,
      createdAt: d.created_at,
    })),
  });
});

async function insertFundraiserMedia(client, campaignId, mediaItems) {
  for (let i = 0; i < mediaItems.length; i += 1) {
    const item = mediaItems[i];
    await client.query(
      `INSERT INTO campaign_media (campaign_id, media_url, media_type, caption, sort_order)
       VALUES ($1, $2, $3, $4, $5)`,
      [campaignId, item.url, item.type, item.caption, i]
    );
  }
}

function normalizeVerificationDocs(input, userId) {
  if (!Array.isArray(input)) return [];
  const ownPrefix = `/api/uploads/private/${userId}-`;
  return input
    .map((item) => {
      const url = String(item?.url || '').trim();
      if (!url.startsWith(ownPrefix)) return null;
      return {
        url,
        fileName: String(item.fileName || item.originalName || '').slice(0, 255) || null,
        mimeType: String(item.mimeType || '').slice(0, 100) || null,
        fileSize: Number.isFinite(Number(item.fileSize)) ? Number(item.fileSize) : null,
        isPublic: item.isPublic === true,
      };
    })
    .filter(Boolean)
    .slice(0, 10);
}

async function insertVerificationDocs(client, campaignId, docs, startOrder = 0) {
  for (let i = 0; i < docs.length; i += 1) {
    const doc = docs[i];
    await client.query(
      `INSERT INTO campaign_verification_docs
         (campaign_id, file_url, file_name, mime_type, file_size, is_public, sort_order)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [campaignId, doc.url, doc.fileName, doc.mimeType, doc.fileSize, doc.isPublic, startOrder + i]
    );
  }
}

/** Public download path for a document the organizer chose to show on the fundraiser page. */
function publicDocUrl(campaignId, docId) {
  return `/api/fundraisers/${campaignId}/documents/${docId}`;
}

function mapMediaRows(rows, coverImageUrl) {
  if (rows?.length) {
    return rows.map((row) => ({
      id: row.id,
      type: row.media_type === 'youtube' ? 'youtube' : 'image',
      url: row.media_url,
      caption: row.caption,
      sortOrder: row.sort_order,
    }));
  }
  if (coverImageUrl) {
    return [
      {
        id: 'cover',
        type: 'image',
        url: coverImageUrl,
        caption: null,
        sortOrder: 0,
      },
    ];
  }
  return [];
}

function mapFundraiser(row) {
  const raised = Number(row.amount_raised || 0);
  const goal = Number(row.goal_amount || 0);
  return {
    id: row.id,
    ref: row.ref || null,
    organizerId: row.organizer_id,
    title: row.title,
    slug: row.slug,
    shortCode: row.short_code || null,
    shortUrl: shortUrlFor(row.short_code),
    story: row.story,
    summary: row.summary,
    goalAmount: goal,
    amountRaised: raised,
    progressPercent: goal > 0 ? Math.min(100, Math.round((raised / goal) * 100)) : 0,
    currency: row.currency,
    donorCount: row.donor_count,
    coverImageUrl: row.cover_image_url,
    media: [],
    status: row.status,
    isVerified: Boolean(row.is_verified),
    closedByStaff: Boolean(row.closed_by_staff),
    deletedAt: row.deleted_at || null,
    deletedById: row.deleted_by || null,
    updatedById: row.updated_by || null,
    beneficiaryType: row.beneficiary_type,
    beneficiaryName: row.beneficiary_name,
    locationCity: row.location_city,
    locationCommunity: row.location_community,
    locationCountry: row.location_country,
    allowComments: row.allow_comments !== false,
    category: row.category_slug
      ? {
          slug: row.category_slug,
          name: row.category_name,
          other: row.category_other || null,
        }
      : null,
    categoryId: row.category_id || null,
    categoryOther: row.category_other || null,
    organizer: {
      id: row.organizer_user_id || row.organizer_id,
      firstName: row.organizer_first_name,
      lastName: row.organizer_last_name,
      avatarUrl: row.organizer_avatar,
      countryCode: row.organizer_country || null,
      createdAt: row.organizer_created_at || null,
      isVerified: Boolean(row.organizer_is_verified),
    },
    publishedAt: row.published_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    receivingPlatforms: [],
  };
}

module.exports = router;
