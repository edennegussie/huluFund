const express = require('express');
const bcrypt = require('bcryptjs');
const { body, query, validationResult } = require('express-validator');
const db = require('../config/db');
const { issueSession, publicUser, revokeAllRefreshTokens } = require('../utils/tokens');
const {
  isStaffRole,
  isPublicAccountRole,
  isSuperAdminRole,
  requireStaff,
  requireSuperAdmin,
} = require('../middleware/staff');
const {
  notifyReporterOfReportChange,
  sendUserNotice,
  resolveOpenCampaignReports,
} = require('../services/reportNotifications');
const { emailField, findUserByEmail } = require('../utils/email');
const { shortUrlFor } = require('../utils/shortLinks');
const { limits } = require('../middleware/rateLimit');

const router = express.Router();

const STAFF_CREATE_ROLES = ['manager', 'super_admin'];
const REPORT_STATUSES = ['pending', 'under_review', 'resolved', 'dismissed'];
const CAMPAIGN_STATUSES = [
  'draft',
  'active',
  'paused',
  'hidden',
  'completed',
  'closed',
  'under_review',
  'removed',
];
const CONTACT_STATUSES = ['new', 'read', 'replied', 'archived'];
const KYC_REVIEW_STATUSES = ['approved', 'rejected', 'resubmit'];

function mapStaff(row) {
  return {
    id: row.id,
    ref: row.ref || null,
    email: row.email,
    firstName: row.first_name,
    lastName: row.last_name,
    phone: row.phone,
    role: row.role,
    isActive: row.is_active,
    emailVerified: row.email_verified,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapNamedActor(id, firstName, lastName, email, { excludeId } = {}) {
  if (!id) return null;
  if (excludeId && id === excludeId) return null;
  return {
    id,
    firstName: firstName || null,
    lastName: lastName || null,
    email: email || null,
  };
}

function mapAdminUser(row) {
  const updatedBy = mapNamedActor(
    row.updated_by,
    row.updated_by_first_name,
    row.updated_by_last_name,
    row.updated_by_email
  );
  // Staff who deactivated (or last updated the account into inactive). Never the member themselves.
  const deactivatedBy =
    mapNamedActor(
      row.deactivated_by,
      row.deactivated_by_first_name,
      row.deactivated_by_last_name,
      row.deactivated_by_email,
      { excludeId: row.id }
    ) || (row.deactivated_at && !row.is_active ? updatedBy : null);

  return {
    ...publicUser(row),
    isActive: row.is_active,
    updatedAt: row.updated_at || null,
    updatedBy,
    deactivatedAt: row.deactivated_at || null,
    deactivatedBy,
    fundraiserCount: row.campaign_count != null ? Number(row.campaign_count) : undefined,
    donationCount: row.donation_count != null ? Number(row.donation_count) : undefined,
    kycStatus: row.kyc_status || null,
  };
}

function mapAdminFundraiser(row) {
  const raised = Number(row.amount_raised || 0);
  const goal = Number(row.goal_amount || 0);
  return {
    id: row.id,
    ref: row.ref || null,
    title: row.title,
    slug: row.slug,
    shortUrl: shortUrlFor(row.short_code),
    story: row.story || null,
    summary: row.summary || null,
    status: row.status,
    isVerified: Boolean(row.is_verified),
    closedByStaff: Boolean(row.closed_by_staff),
    deletedAt: row.deleted_at || null,
    deletedBy: row.deleted_by
      ? {
          id: row.deleted_by,
          firstName: row.deleted_by_first_name || null,
          lastName: row.deleted_by_last_name || null,
          email: row.deleted_by_email || null,
        }
      : null,
    updatedBy: row.updated_by
      ? {
          id: row.updated_by,
          firstName: row.updated_by_first_name || null,
          lastName: row.updated_by_last_name || null,
          email: row.updated_by_email || null,
        }
      : null,
    goalAmount: goal,
    amountRaised: raised,
    progressPercent: goal > 0 ? Math.min(100, Math.round((raised / goal) * 100)) : 0,
    donorCount: Number(row.donor_count || 0),
    currency: row.currency,
    coverImageUrl: row.cover_image_url,
    categorySlug: row.category_slug || null,
    categoryName: row.category_name || null,
    categoryOther: row.category_other || null,
    beneficiaryType: row.beneficiary_type || null,
    beneficiaryName: row.beneficiary_name || null,
    locationCity: row.location_city || null,
    locationCommunity: row.location_community || null,
    locationCountry: row.location_country || null,
    endDate: row.end_date || null,
    organizer: {
      id: row.organizer_id,
      firstName: row.organizer_first_name,
      lastName: row.organizer_last_name,
      email: row.organizer_email,
      ref: row.organizer_ref || null,
    },
    reportCount: row.report_count != null ? Number(row.report_count) : 0,
    publishedAt: row.published_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapReport(row) {
  const campaignId = row.resolved_campaign_id || row.campaign_id || row.comment_campaign_id || null;
  return {
    id: row.id,
    ref: row.ref || null,
    targetType: row.target_type,
    reason: row.reason,
    details: row.details,
    status: row.status,
    resolutionNotes: row.resolution_notes,
    reviewedAt: row.reviewed_at,
    createdAt: row.created_at,
    fundraiser: campaignId
      ? {
          id: campaignId,
          ref: row.campaign_ref || null,
          title: row.campaign_title,
          slug: row.campaign_slug,
          status: row.campaign_status,
        }
      : null,
    comment: row.comment_id
      ? {
          id: row.comment_id,
          ref: row.comment_ref || null,
          body: row.comment_body,
          isHidden: Boolean(row.comment_is_hidden),
          createdAt: row.comment_created_at || null,
          author: row.comment_author_id
            ? {
                id: row.comment_author_id,
                firstName: row.comment_author_first_name,
                lastName: row.comment_author_last_name,
                email: row.comment_author_email,
              }
            : null,
        }
      : null,
    reporter: row.reporter_id
      ? {
          id: row.reporter_id,
          firstName: row.reporter_first_name,
          lastName: row.reporter_last_name,
          email: row.reporter_email,
        }
      : null,
    reviewer: row.reviewed_by
      ? {
          id: row.reviewed_by,
          firstName: row.reviewer_first_name,
          lastName: row.reviewer_last_name,
        }
      : null,
  };
}

function mapKycAdmin(row) {
  return {
    id: row.id,
    ref: row.ref || null,
    userId: row.user_id,
    status: row.status,
    legalFirstName: row.legal_first_name,
    legalLastName: row.legal_last_name,
    dateOfBirth: row.date_of_birth,
    nationality: row.nationality,
    addressLine1: row.address_line1,
    addressLine2: row.address_line2,
    city: row.city,
    region: row.region,
    postalCode: row.postal_code,
    countryCode: row.country_code,
    idDocumentType: row.id_document_type,
    idDocumentNumber: row.id_document_number,
    idDocumentFrontUrl: row.id_document_front_url,
    idDocumentBackUrl: row.id_document_back_url,
    selfieUrl: row.selfie_url,
    rejectionReason: row.rejection_reason,
    submittedAt: row.submitted_at,
    reviewedAt: row.reviewed_at,
    user: {
      id: row.user_id,
      email: row.user_email,
      firstName: row.user_first_name,
      lastName: row.user_last_name,
      phone: row.user_phone,
      role: row.user_role,
      isVerified: Boolean(row.user_is_verified),
    },
  };
}

/* ── Auth ─────────────────────────────────────────────────────────────── */

router.post(
  '/signin',
  limits.signinPerIp,
  limits.signinPerLogin,
  [emailField('email'), body('password').notEmpty()],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { email, password } = req.body;
    const user = await findUserByEmail(db, email);

    if (!user || !user.password_hash || !isStaffRole(user.role)) {
      return res.status(401).json({ error: 'Invalid staff credentials' });
    }
    const ok = await bcrypt.compare(password, user.password_hash);
    if (!ok) {
      return res.status(401).json({ error: 'Invalid staff credentials' });
    }
    if (!user.is_active) {
      return res.status(403).json({ error: 'This staff account is deactivated' });
    }

    return res.json({ ...(await issueSession(user, req)), user: mapStaff(user) });
  }
);

router.get('/me', requireStaff, async (req, res) => {
  const result = await db.query('SELECT * FROM users WHERE id = $1', [req.user.id]);
  const user = result.rows[0];
  if (!user || !isStaffRole(user.role) || !user.is_active) {
    return res.status(401).json({ error: 'Staff session invalid' });
  }
  return res.json({ user: mapStaff(user) });
});

/* ── Dashboard ─────────────────────────────────────────────────────────── */

const REFERENCE_LOOKUPS = {
  FR: { type: 'fundraiser', sql: `SELECT id, title AS label FROM campaigns WHERE ref = $1` },
  USR: {
    type: 'user',
    sql: `SELECT id, url_key, role, is_active,
                 TRIM(CONCAT(first_name, ' ', last_name)) AS label FROM users WHERE ref = $1`,
  },
  DON: {
    type: 'donation',
    sql: `SELECT d.id, d.campaign_id, c.title AS label
          FROM donations d JOIN campaigns c ON c.id = d.campaign_id WHERE d.ref = $1`,
  },
  RPT: {
    type: 'report',
    sql: `SELECT id, target_type, reason AS label FROM content_reports WHERE ref = $1`,
  },
  MSG: { type: 'message', sql: `SELECT id, name AS label FROM contact_messages WHERE ref = $1` },
  KYC: {
    type: 'kyc',
    sql: `SELECT k.id, k.user_id, u.url_key AS user_url_key,
                 TRIM(CONCAT(u.first_name, ' ', u.last_name)) AS label
          FROM kyc_verifications k JOIN users u ON u.id = k.user_id WHERE k.ref = $1`,
  },
  CMT: {
    type: 'comment',
    sql: `SELECT cm.id, cm.campaign_id, c.title AS label
          FROM comments cm JOIN campaigns c ON c.id = cm.campaign_id WHERE cm.ref = $1`,
  },
  UPD: {
    type: 'update',
    sql: `SELECT u.id, u.campaign_id, c.title AS label
          FROM campaign_updates u JOIN campaigns c ON c.id = u.campaign_id WHERE u.ref = $1`,
  },
  CNV: {
    type: 'conversation',
    sql: `SELECT c.id, c.user_low_id AS user_id, u.url_key AS user_url_key, NULL AS label
          FROM user_conversations c
          JOIN users u ON u.id = c.user_low_id
          WHERE c.ref = $1`,
  },
};

router.get('/lookup', requireStaff, async (req, res) => {
  const ref = String(req.query.ref || '').trim().toUpperCase();
  const match = /^([A-Z]+)-(\d+)$/.exec(ref);
  const lookup = match && REFERENCE_LOOKUPS[match[1]];
  if (!lookup) {
    return res.status(400).json({ error: 'Enter a reference such as FR-100001 or DON-100001' });
  }
  const result = await db.query(lookup.sql, [ref]);
  const row = result.rows[0];
  if (!row) return res.status(404).json({ error: `Nothing found for ${ref}` });
  return res.json({
    ref,
    type: lookup.type,
    id: row.id,
    urlKey: row.url_key || null,
    label: row.label || null,
    fundraiserId: row.campaign_id || null,
    userId: row.user_id || null,
    userUrlKey: row.user_url_key || null,
    targetType: row.target_type || null,
    userRole: row.role || null,
    userActive: row.is_active ?? null,
  });
});

router.get('/dashboard', requireStaff, async (_req, res) => {
  const [users, campaigns, reports, kyc, contact] = await Promise.all([
    db.query(
      `SELECT
         COUNT(*)::int AS total,
         COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '7 days')::int AS new_7d,
         COUNT(*) FILTER (WHERE is_active = FALSE)::int AS deactivated
       FROM users
       WHERE role IN ('member', 'donor', 'organizer')`
    ),
    db.query(
      `SELECT
         COUNT(*) FILTER (WHERE status = 'active' AND deleted_at IS NULL)::int AS active,
         COUNT(*) FILTER (WHERE status = 'paused' AND deleted_at IS NULL)::int AS paused,
         COUNT(*) FILTER (WHERE status = 'hidden' AND deleted_at IS NULL)::int AS status_hidden,
         COUNT(*) FILTER (WHERE status = 'closed' AND deleted_at IS NULL)::int AS closed,
         COUNT(*) FILTER (WHERE status = 'under_review' AND deleted_at IS NULL)::int AS under_review,
         COUNT(*) FILTER (
           WHERE deleted_at IS NULL
             AND is_verified = FALSE
             AND EXISTS (
               SELECT 1 FROM campaign_verification_docs d WHERE d.campaign_id = campaigns.id
             )
         )::int AS verification_queue,
         COUNT(*) FILTER (WHERE deleted_at IS NOT NULL)::int AS soft_deleted,
         COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '7 days' AND deleted_at IS NULL)::int AS new_7d
       FROM campaigns
       WHERE status != 'removed'`
    ),
    db.query(
      `SELECT
         COUNT(*) FILTER (WHERE status = 'pending')::int AS pending,
         COUNT(*) FILTER (WHERE status = 'under_review')::int AS under_review,
         COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '7 days')::int AS new_7d,
         COUNT(*) FILTER (WHERE target_type = 'fundraiser' AND status = 'pending')::int AS fundraiser_pending,
         COUNT(*) FILTER (WHERE target_type = 'fundraiser' AND status = 'under_review')::int AS fundraiser_under_review,
         COUNT(*) FILTER (WHERE target_type = 'comment' AND status = 'pending')::int AS comment_pending,
         COUNT(*) FILTER (WHERE target_type = 'comment' AND status = 'under_review')::int AS comment_under_review
       FROM content_reports`
    ),
    db.query(
      `SELECT COUNT(*)::int AS pending
       FROM kyc_verifications
       WHERE status = 'pending' AND submitted_at IS NOT NULL`
    ),
    db.query(
      `SELECT COUNT(*)::int AS unread
       FROM contact_messages
       WHERE status = 'new' AND COALESCE(origin, 'user') = 'user'`
    ),
  ]);

  return res.json({
    stats: {
      users: users.rows[0],
      fundraisers: campaigns.rows[0],
      reports: reports.rows[0],
      kycPending: kyc.rows[0].pending,
      contactUnread: contact.rows[0].unread,
    },
  });
});

/* ── Staff management (super admin) ────────────────────────────────────── */

router.get('/staff', requireSuperAdmin, async (_req, res) => {
  const result = await db.query(
    `SELECT * FROM users
     WHERE role IN ('super_admin', 'manager', 'admin')
     ORDER BY
       CASE role
         WHEN 'super_admin' THEN 0
         WHEN 'admin' THEN 1
         WHEN 'manager' THEN 2
         ELSE 3
       END,
       created_at ASC`
  );
  return res.json({ staff: result.rows.map(mapStaff) });
});

router.post(
  '/staff',
  requireSuperAdmin,
  [
    emailField('email'),
    body('password').isLength({ min: 8 }),
    body('firstName').trim().isLength({ min: 1, max: 100 }),
    body('lastName').trim().isLength({ min: 1, max: 100 }),
    body('phone').optional({ nullable: true }).isString(),
    body('role').isIn(STAFF_CREATE_ROLES),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { email, password, firstName, lastName, phone, role } = req.body;
    if (await findUserByEmail(db, email)) {
      return res.status(409).json({ error: 'An account with this email already exists' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const result = await db.query(
      `INSERT INTO users
         (email, password_hash, first_name, last_name, phone, locale, role, email_verified, country_code)
       VALUES ($1, $2, $3, $4, $5, 'en', $6, TRUE, 'ET')
       RETURNING *`,
      [email, passwordHash, firstName, lastName, phone || null, role]
    );

    await db.query(
      `INSERT INTO kyc_verifications (user_id, status) VALUES ($1, 'not_started')
       ON CONFLICT (user_id) DO NOTHING`,
      [result.rows[0].id]
    );

    return res.status(201).json({ staff: mapStaff(result.rows[0]) });
  }
);

router.patch(
  '/staff/:id',
  requireSuperAdmin,
  [
    body('role').optional().isIn(STAFF_CREATE_ROLES),
    body('isActive').optional().isBoolean(),
    body('firstName').optional().trim().isLength({ min: 1, max: 100 }),
    body('lastName').optional().trim().isLength({ min: 1, max: 100 }),
    body('phone').optional({ nullable: true }).isString(),
    body('password').optional().isLength({ min: 8 }),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const target = await db.query('SELECT * FROM users WHERE id = $1', [req.params.id]);
    const staff = target.rows[0];
    if (!staff || !isStaffRole(staff.role)) {
      return res.status(404).json({ error: 'Staff member not found' });
    }

    if (staff.id === req.user.id && req.body.isActive === false) {
      return res.status(400).json({ error: 'You cannot deactivate your own account' });
    }
    if (staff.id === req.user.id && req.body.role && req.body.role !== staff.role) {
      return res.status(400).json({ error: 'You cannot change your own role' });
    }

    let passwordHash = null;
    if (req.body.password) {
      passwordHash = await bcrypt.hash(req.body.password, 10);
    }

    const result = await db.query(
      `UPDATE users SET
         first_name = COALESCE($1, first_name),
         last_name = COALESCE($2, last_name),
         phone = CASE WHEN $3::text IS NULL THEN phone ELSE $3 END,
         role = COALESCE($4::user_role, role),
         is_active = COALESCE($5::boolean, is_active),
         deactivated_at = CASE
           WHEN $5::boolean = FALSE AND is_active = TRUE THEN NOW()
           WHEN $5::boolean = TRUE THEN NULL
           ELSE deactivated_at
         END,
         deactivated_by = CASE
           WHEN $5::boolean = FALSE AND is_active = TRUE THEN $8
           WHEN $5::boolean = TRUE THEN NULL
           ELSE deactivated_by
         END,
         password_hash = COALESCE($6, password_hash),
         updated_by = $8,
         updated_at = NOW()
       WHERE id = $7
       RETURNING *`,
      [
        req.body.firstName || null,
        req.body.lastName || null,
        req.body.phone === undefined ? null : req.body.phone || null,
        req.body.role || null,
        req.body.isActive === undefined ? null : req.body.isActive,
        passwordHash,
        req.params.id,
        req.user.id,
      ]
    );

    if (req.body.isActive === false || passwordHash || (req.body.role && req.body.role !== staff.role)) {
      await revokeAllRefreshTokens(staff.id);
    }

    return res.json({ staff: mapStaff(result.rows[0]) });
  }
);

/* ── Public users ──────────────────────────────────────────────────────── */

router.get(
  '/users',
  requireStaff,
  [
    query('q').optional().isString(),
    query('participation').optional().isIn(['all', 'organizing', 'donating']),
    query('active').optional().isIn(['true', 'false', 'all']),
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
  ],
  async (req, res) => {
    const page = Number(req.query.page || 1);
    const limit = Number(req.query.limit || 25);
    const offset = (page - 1) * limit;
    const params = [];
    let where = `u.role IN ('member', 'donor', 'organizer')`;

    if (req.query.participation === 'organizing') {
      where += ` AND EXISTS (
        SELECT 1 FROM campaigns c
        WHERE c.organizer_id = u.id AND c.status != 'removed' AND c.deleted_at IS NULL
      )`;
    }
    if (req.query.participation === 'donating') {
      where += ` AND EXISTS (
        SELECT 1 FROM donations d WHERE d.donor_id = u.id AND d.status = 'succeeded'
      )`;
    }
    if (req.query.active === 'true') where += ' AND u.is_active = TRUE';
    if (req.query.active === 'false') where += ' AND u.is_active = FALSE';
    if (req.query.q) {
      params.push(`%${req.query.q}%`);
      where += ` AND (
        u.email ILIKE $${params.length}
        OR u.first_name ILIKE $${params.length}
        OR u.last_name ILIKE $${params.length}
        OR u.phone ILIKE $${params.length}
        OR u.ref ILIKE $${params.length}
      )`;
    }

    params.push(limit, offset);
    const result = await db.query(
      `SELECT u.*,
              k.status AS kyc_status,
              (SELECT COUNT(*)::int FROM campaigns c
               WHERE c.organizer_id = u.id AND c.status != 'removed' AND c.deleted_at IS NULL) AS campaign_count,
              (SELECT COUNT(*)::int FROM donations d WHERE d.donor_id = u.id AND d.status = 'succeeded') AS donation_count
       FROM users u
       LEFT JOIN kyc_verifications k ON k.user_id = u.id
       WHERE ${where}
       ORDER BY u.created_at DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );

    const count = await db.query(
      `SELECT COUNT(*)::int AS total FROM users u WHERE ${where}`,
      params.slice(0, -2)
    );

    return res.json({
      users: result.rows.map(mapAdminUser),
      pagination: { page, limit, total: count.rows[0].total },
    });
  }
);

router.get('/users/:urlKey', requireStaff, async (req, res) => {
  const result = await db.query(
    `SELECT u.*,
            k.status AS kyc_status,
            db.first_name AS deactivated_by_first_name,
            db.last_name AS deactivated_by_last_name,
            db.email AS deactivated_by_email,
            ub.first_name AS updated_by_first_name,
            ub.last_name AS updated_by_last_name,
            ub.email AS updated_by_email,
            (SELECT COUNT(*)::int FROM campaigns c
             WHERE c.organizer_id = u.id AND c.status != 'removed' AND c.deleted_at IS NULL) AS campaign_count,
            (SELECT COUNT(*)::int FROM donations d WHERE d.donor_id = u.id AND d.status = 'succeeded') AS donation_count
     FROM users u
     LEFT JOIN kyc_verifications k ON k.user_id = u.id
     LEFT JOIN users db ON db.id = u.deactivated_by
     LEFT JOIN users ub ON ub.id = u.updated_by
     WHERE u.url_key = $1`,
    [req.params.urlKey]
  );
  const row = result.rows[0];
  if (!row) return res.status(404).json({ error: 'User not found' });
  if (isStaffRole(row.role) || !isPublicAccountRole(row.role)) {
    return res.status(400).json({ error: 'Use staff endpoints to manage staff accounts' });
  }

  const [campaigns, donations, kyc] = await Promise.all([
    db.query(
      `SELECT c.id, c.ref, c.title, c.slug, c.status, c.currency, c.goal_amount, c.amount_raised,
              c.donor_count, c.deleted_at, c.updated_at, c.is_verified
       FROM campaigns c
       WHERE c.organizer_id = $1
       ORDER BY c.updated_at DESC
       LIMIT 40`,
      [row.id]
    ),
    db.query(
      `SELECT d.id, d.ref, d.amount, d.currency, d.message, d.created_at, d.is_anonymous,
              c.id AS campaign_id, c.title AS campaign_title, c.slug AS campaign_slug
       FROM donations d
       JOIN campaigns c ON c.id = d.campaign_id
       WHERE d.donor_id = $1 AND d.status = 'succeeded'
       ORDER BY d.created_at DESC
       LIMIT 40`,
      [row.id]
    ),
    db.query(
      `SELECT k.*,
              u.email AS user_email, u.first_name AS user_first_name,
              u.last_name AS user_last_name, u.phone AS user_phone, u.role AS user_role
       FROM kyc_verifications k
       JOIN users u ON u.id = k.user_id
       WHERE k.user_id = $1`,
      [row.id]
    ),
  ]);

  return res.json({
    user: mapAdminUser(row),
    kyc: kyc.rows[0] ? mapKycAdmin(kyc.rows[0]) : null,
    fundraisers: campaigns.rows.map((c) => ({
      id: c.id,
      ref: c.ref,
      title: c.title,
      slug: c.slug,
      status: c.status,
      isVerified: Boolean(c.is_verified),
      deletedAt: c.deleted_at || null,
      currency: c.currency,
      goalAmount: Number(c.goal_amount),
      amountRaised: Number(c.amount_raised),
      donorCount: Number(c.donor_count || 0),
      updatedAt: c.updated_at,
    })),
    donations: donations.rows.map((d) => ({
      id: d.id,
      ref: d.ref,
      amount: Number(d.amount),
      currency: d.currency,
      message: d.message,
      isAnonymous: Boolean(d.is_anonymous),
      createdAt: d.created_at,
      fundraiser: {
        id: d.campaign_id,
        title: d.campaign_title,
        slug: d.campaign_slug,
      },
    })),
  });
});

router.patch(
  '/users/:urlKey',
  requireStaff,
  [body('isActive').optional().isBoolean()],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const target = await db.query('SELECT * FROM users WHERE url_key = $1', [
      req.params.urlKey,
    ]);
    const user = target.rows[0];
    if (!user) return res.status(404).json({ error: 'User not found' });
    if (isStaffRole(user.role) || !isPublicAccountRole(user.role)) {
      return res.status(400).json({ error: 'Use staff endpoints to manage staff accounts' });
    }

    const nextActive =
      req.body.isActive === undefined ? user.is_active : Boolean(req.body.isActive);

    await db.query(
      `UPDATE users SET
         is_active = $1,
         deactivated_at = CASE
           WHEN $1 = FALSE AND is_active = TRUE THEN NOW()
           WHEN $1 = TRUE THEN NULL
           ELSE deactivated_at
         END,
         deactivated_by = CASE
           WHEN $1 = FALSE AND is_active = TRUE THEN $2
           WHEN $1 = TRUE THEN NULL
           ELSE deactivated_by
         END,
         updated_by = $2,
         updated_at = NOW()
       WHERE id = $3`,
      [nextActive, req.user.id, user.id]
    );
    if (!nextActive) await revokeAllRefreshTokens(user.id);

    const refreshed = await db.query(
      `SELECT u.*,
              k.status AS kyc_status,
              db.first_name AS deactivated_by_first_name,
              db.last_name AS deactivated_by_last_name,
              db.email AS deactivated_by_email,
              ub.first_name AS updated_by_first_name,
              ub.last_name AS updated_by_last_name,
              ub.email AS updated_by_email
       FROM users u
       LEFT JOIN kyc_verifications k ON k.user_id = u.id
       LEFT JOIN users db ON db.id = u.deactivated_by
       LEFT JOIN users ub ON ub.id = u.updated_by
       WHERE u.id = $1`,
      [user.id]
    );

    return res.json({
      user: mapAdminUser(refreshed.rows[0]),
    });
  }
);

/* ── Deactivated users (restore via apps menu) ─────────────────────────── */

router.get(
  '/deactivated-users',
  requireStaff,
  [
    query('q').optional().isString(),
    query('deactivatedBy').optional().isIn(['all', 'self', 'admin']),
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
  ],
  async (req, res) => {
    const page = Number(req.query.page || 1);
    const limit = Number(req.query.limit || 25);
    const offset = (page - 1) * limit;
    const params = [];
    let where = `u.is_active = FALSE AND u.role IN ('member', 'donor', 'organizer')`;

    if (req.query.deactivatedBy === 'self') {
      // Member self-deactivate (no staff actor stamped).
      where += ` AND (u.deactivated_by IS NULL OR u.deactivated_by = u.id)`;
    } else if (req.query.deactivatedBy === 'admin') {
      // Staff deactivated the account.
      where += ` AND u.deactivated_by IS NOT NULL AND u.deactivated_by <> u.id`;
    }

    if (req.query.q) {
      params.push(`%${req.query.q}%`);
      where += ` AND (
        u.email ILIKE $${params.length}
        OR u.first_name ILIKE $${params.length}
        OR u.last_name ILIKE $${params.length}
        OR u.phone ILIKE $${params.length}
        OR u.ref ILIKE $${params.length}
      )`;
    }

    params.push(limit, offset);
    const result = await db.query(
      `SELECT u.id, u.url_key, u.email, u.first_name, u.last_name, u.phone, u.deactivated_at,
              u.deactivated_by, u.updated_by,
              db.id AS deactivated_by_id,
              db.first_name AS deactivated_by_first_name,
              db.last_name AS deactivated_by_last_name,
              db.email AS deactivated_by_email,
              ub.id AS updated_by_id,
              ub.first_name AS updated_by_first_name,
              ub.last_name AS updated_by_last_name,
              ub.email AS updated_by_email
       FROM users u
       LEFT JOIN users db ON db.id = u.deactivated_by AND u.deactivated_by <> u.id
       LEFT JOIN users ub ON ub.id = u.updated_by
       WHERE ${where}
       ORDER BY u.deactivated_at DESC NULLS LAST, u.updated_at DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );
    const count = await db.query(
      `SELECT COUNT(*)::int AS total FROM users u WHERE ${where}`,
      params.slice(0, -2)
    );

    return res.json({
      items: result.rows.map((row) => {
        const deactivatedBy =
          mapNamedActor(
            row.deactivated_by_id,
            row.deactivated_by_first_name,
            row.deactivated_by_last_name,
            row.deactivated_by_email
          ) ||
          mapNamedActor(
            row.updated_by_id,
            row.updated_by_first_name,
            row.updated_by_last_name,
            row.updated_by_email,
            { excludeId: row.id }
          );

        return {
          id: row.id,
          recordId: row.url_key,
          recordType: 'user',
          recordName:
            [row.first_name, row.last_name].filter(Boolean).join(' ').trim() ||
            row.email ||
            'User',
          recordSlug: row.email || row.phone || null,
          deactivatedAt: row.deactivated_at,
          deactivatedBy,
        };
      }),
      pagination: { page, limit, total: count.rows[0].total },
    });
  }
);

router.post('/deactivated-users/:urlKey/restore', requireStaff, async (req, res) => {
  const target = await db.query('SELECT * FROM users WHERE url_key = $1', [
    req.params.urlKey,
  ]);
  const user = target.rows[0];
  if (!user) return res.status(404).json({ error: 'User not found' });
  if (isStaffRole(user.role) || !isPublicAccountRole(user.role)) {
    return res.status(400).json({ error: 'Use staff endpoints to manage staff accounts' });
  }
  if (user.is_active) {
    return res.status(400).json({ error: 'Account is already active' });
  }

  await db.query(
    `UPDATE users SET
       is_active = TRUE,
       deactivated_at = NULL,
       deactivated_by = NULL,
       updated_by = $2,
       updated_at = NOW()
     WHERE id = $1`,
    [user.id, req.user.id]
  );

  return res.json({ ok: true });
});

/* ── Recycle bin (soft-deleted records) ────────────────────────────────── */

router.get(
  '/recycle-bin',
  requireStaff,
  [
    query('q').optional().isString(),
    query('recordType').optional().isIn(['all', 'fundraiser']),
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
  ],
  async (req, res) => {
    const page = Number(req.query.page || 1);
    const limit = Number(req.query.limit || 25);
    const offset = (page - 1) * limit;
    const recordType = req.query.recordType || 'all';
    const q = String(req.query.q || '').trim();
    const params = [];
    let where = 'c.deleted_at IS NOT NULL';

    if (recordType !== 'all' && recordType !== 'fundraiser') {
      return res.json({ items: [], pagination: { page, limit, total: 0 } });
    }
    if (q) {
      params.push(`%${q}%`);
      where += ` AND (c.title ILIKE $${params.length} OR c.slug ILIKE $${params.length} OR c.ref ILIKE $${params.length})`;
    }

    params.push(limit, offset);
    const result = await db.query(
      `SELECT c.id, c.ref, c.title, c.slug, c.deleted_at,
              db.id AS deleted_by_id,
              db.first_name AS deleted_by_first_name,
              db.last_name AS deleted_by_last_name,
              db.email AS deleted_by_email
       FROM campaigns c
       LEFT JOIN users db ON db.id = c.deleted_by
       WHERE ${where}
       ORDER BY c.deleted_at DESC NULLS LAST
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );

    const count = await db.query(
      `SELECT COUNT(*)::int AS total FROM campaigns c WHERE ${where}`,
      params.slice(0, -2)
    );

    return res.json({
      items: result.rows.map((row) => ({
        id: row.id,
        recordId: row.id,
        recordType: 'fundraiser',
        recordName: row.title,
        recordSlug: row.slug,
        deletedAt: row.deleted_at,
        deletedBy: row.deleted_by_id
          ? {
              id: row.deleted_by_id,
              firstName: row.deleted_by_first_name,
              lastName: row.deleted_by_last_name,
              email: row.deleted_by_email,
            }
          : null,
      })),
      pagination: { page, limit, total: count.rows[0].total },
    });
  }
);

router.post(
  '/recycle-bin/:recordType/:recordId/restore',
  requireStaff,
  async (req, res) => {
    const { recordType, recordId } = req.params;
    if (recordType !== 'fundraiser') {
      return res.status(400).json({ error: 'Unsupported record type' });
    }

    const existing = await db.query(
      `SELECT id, deleted_at FROM campaigns WHERE id = $1`,
      [recordId]
    );
    if (!existing.rows[0]) {
      return res.status(404).json({ error: 'Record not found' });
    }
    if (!existing.rows[0].deleted_at) {
      return res.status(400).json({ error: 'Record is not in the recycle bin' });
    }

    await db.query(
      `UPDATE campaigns SET
         deleted_at = NULL,
         deleted_by = NULL,
         updated_by = $2,
         updated_at = NOW()
       WHERE id = $1`,
      [recordId, req.user.id]
    );

    return res.json({ ok: true, recordType, recordId });
  }
);

/* ── Fundraisers ────────────────────────────────────────────────────────── */

router.get(
  '/fundraisers',
  requireStaff,
  [
    query('q').optional().isString(),
    query('status').optional().isIn([...CAMPAIGN_STATUSES, 'all']),
    query('deleted').optional().isIn(['true', 'false', 'all']),
    // Fundraiser verification queue: only causes that uploaded verify-stage documents
    query('verificationQueue').optional().isIn(['true', 'false']),
    query('verified').optional().isIn(['true', 'false', 'all']),
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
  ],
  async (req, res) => {
    const page = Number(req.query.page || 1);
    const limit = Number(req.query.limit || 25);
    const offset = (page - 1) * limit;
    const params = [];
    let where = 'TRUE';

    if (req.query.status && req.query.status !== 'all') {
      params.push(req.query.status);
      where = `c.status = $${params.length}`;
    } else {
      where = `c.status != 'removed'`;
    }
    if (req.query.deleted === 'true') where += ' AND c.deleted_at IS NOT NULL';
    else if (req.query.deleted === 'all') {
      /* include soft-deleted */
    } else {
      where += ' AND c.deleted_at IS NULL';
    }
    if (req.query.verificationQueue === 'true') {
      where += ` AND EXISTS (
        SELECT 1 FROM campaign_verification_docs d WHERE d.campaign_id = c.id
      )`;
    }
    if (req.query.verified === 'true') where += ' AND c.is_verified = TRUE';
    if (req.query.verified === 'false') where += ' AND c.is_verified = FALSE';
    if (req.query.q) {
      params.push(`%${req.query.q}%`);
      where += ` AND (c.title ILIKE $${params.length} OR c.slug ILIKE $${params.length} OR c.ref ILIKE $${params.length})`;
    }

    params.push(limit, offset);
    const result = await db.query(
      `SELECT c.*,
              cat.slug AS category_slug, cat.name_en AS category_name,
              u.first_name AS organizer_first_name, u.last_name AS organizer_last_name,
              u.email AS organizer_email, u.ref AS organizer_ref,
              (SELECT COUNT(*)::int FROM content_reports r
               WHERE r.campaign_id = c.id AND r.status IN ('pending', 'under_review')) AS report_count
       FROM campaigns c
       LEFT JOIN categories cat ON cat.id = c.category_id
       JOIN users u ON u.id = c.organizer_id
       WHERE ${where}
       ORDER BY c.updated_at DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );

    const count = await db.query(
      `SELECT COUNT(*)::int AS total FROM campaigns c WHERE ${where}`,
      params.slice(0, -2)
    );

    return res.json({
      fundraisers: result.rows.map(mapAdminFundraiser),
      pagination: { page, limit, total: count.rows[0].total },
    });
  }
);

router.get('/fundraisers/:id', requireStaff, async (req, res) => {
  const result = await db.query(
    `SELECT c.*,
            cat.slug AS category_slug, cat.name_en AS category_name,
            u.first_name AS organizer_first_name, u.last_name AS organizer_last_name,
            u.email AS organizer_email, u.ref AS organizer_ref,
            ub.first_name AS updated_by_first_name,
            ub.last_name AS updated_by_last_name,
            ub.email AS updated_by_email,
            db.first_name AS deleted_by_first_name,
            db.last_name AS deleted_by_last_name,
            db.email AS deleted_by_email,
            (SELECT COUNT(*)::int FROM content_reports r
             WHERE r.campaign_id = c.id AND r.status IN ('pending', 'under_review')) AS report_count
     FROM campaigns c
     LEFT JOIN categories cat ON cat.id = c.category_id
     JOIN users u ON u.id = c.organizer_id
     LEFT JOIN users ub ON ub.id = c.updated_by
     LEFT JOIN users db ON db.id = c.deleted_by
     WHERE c.id = $1`,
    [req.params.id]
  );
  if (!result.rows[0]) {
    return res.status(404).json({ error: 'Fundraiser not found' });
  }

  const campaignId = result.rows[0].id;
  const [media, updates, donations, comments, docs] = await Promise.all([
    db.query(
      `SELECT id, media_url, media_type, caption, sort_order
       FROM campaign_media
       WHERE campaign_id = $1
       ORDER BY sort_order ASC, created_at ASC`,
      [campaignId]
    ),
    db.query(
      `SELECT id, ref, title, body, media_url, created_at
       FROM campaign_updates
       WHERE campaign_id = $1
       ORDER BY created_at DESC
       LIMIT 30`,
      [campaignId]
    ),
    db.query(
      `SELECT id, ref, amount, tip_amount, currency, is_anonymous, donor_display_name, message, created_at
       FROM donations
       WHERE campaign_id = $1 AND status = 'succeeded'
       ORDER BY created_at DESC
       LIMIT 30`,
      [campaignId]
    ),
    db.query(
      `SELECT cm.id, cm.ref, cm.body, cm.is_hidden, cm.created_at,
              u.first_name, u.last_name, u.email
       FROM comments cm
       LEFT JOIN users u ON u.id = cm.user_id
       WHERE cm.campaign_id = $1
       ORDER BY cm.created_at DESC
       LIMIT 40`,
      [campaignId]
    ),
    db.query(
      `SELECT id, file_url, file_name, mime_type, is_public, created_at
       FROM campaign_verification_docs
       WHERE campaign_id = $1
       ORDER BY sort_order ASC, created_at ASC`,
      [campaignId]
    ),
  ]);

  const fundraiser = mapAdminFundraiser(result.rows[0]);
  fundraiser.media = media.rows.map((m) => ({
    id: m.id,
    url: m.media_url,
    type: m.media_type,
    caption: m.caption,
    sortOrder: m.sort_order,
  }));

  return res.json({
    fundraiser,
    updates: updates.rows.map((u) => ({
      id: u.id,
      ref: u.ref,
      title: u.title,
      body: u.body,
      mediaUrl: u.media_url,
      createdAt: u.created_at,
    })),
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
    comments: comments.rows.map((c) => ({
      id: c.id,
      ref: c.ref,
      body: c.body,
      isHidden: Boolean(c.is_hidden),
      createdAt: c.created_at,
      author: c.first_name
        ? { firstName: c.first_name, lastName: c.last_name, email: c.email }
        : null,
    })),
    verificationDocs: docs.rows.map((d) => ({
      id: d.id,
      fileUrl: d.file_url,
      fileName: d.file_name,
      mimeType: d.mime_type,
      isPublic: d.is_public,
      createdAt: d.created_at,
    })),
  });
});

router.patch(
  '/fundraisers/:id',
  requireStaff,
  [
    body('status').optional().isIn(CAMPAIGN_STATUSES),
    body('deleted').optional().isBoolean(),
    body('isVerified').optional().isBoolean(),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    // Policy take-down (status = removed) is super-admin only on the catalog.
    // Managers take down via Moderation report resolution instead.
    if (req.body.status === 'removed' && !isSuperAdminRole(req.user.role)) {
      return res.status(403).json({
        error: 'Only super admins can take down fundraisers from the catalog',
      });
    }

    const existing = await db.query(`SELECT id FROM campaigns WHERE id = $1`, [req.params.id]);
    if (!existing.rows[0]) {
      return res.status(404).json({ error: 'Fundraiser not found' });
    }

    // Staff closures lock the status from the organizer; any other staff status change unlocks it.
    const result = await db.query(
      `UPDATE campaigns SET
         status = COALESCE($1::campaign_status, status),
         closed_by_staff = CASE
           WHEN $1::campaign_status IS NULL THEN closed_by_staff
           ELSE $1::campaign_status = 'closed'
         END,
         published_at = CASE
           WHEN $1::campaign_status = 'active' AND published_at IS NULL THEN NOW()
           ELSE published_at
         END,
         is_verified = COALESCE($2::boolean, is_verified),
         deleted_at = CASE
           WHEN $3::boolean IS NULL THEN deleted_at
           WHEN $3::boolean = TRUE THEN COALESCE(deleted_at, NOW())
           ELSE NULL
         END,
         deleted_by = CASE
           WHEN $3::boolean IS NULL THEN deleted_by
           WHEN $3::boolean = TRUE THEN COALESCE(deleted_by, $5)
           ELSE NULL
         END,
         updated_by = $5,
         updated_at = NOW()
       WHERE id = $4
       RETURNING *`,
      [
        req.body.status || null,
        req.body.isVerified === undefined ? null : req.body.isVerified,
        req.body.deleted === undefined ? null : req.body.deleted,
        req.params.id,
        req.user.id,
      ]
    );

    if (req.body.status === 'removed') {
      await resolveOpenCampaignReports({ campaignId: req.params.id, staffId: req.user.id });
    }

    const row = await db.query(
      `SELECT c.*,
              cat.slug AS category_slug, cat.name_en AS category_name,
              u.first_name AS organizer_first_name, u.last_name AS organizer_last_name,
              u.email AS organizer_email, u.ref AS organizer_ref,
              ub.first_name AS updated_by_first_name,
              ub.last_name AS updated_by_last_name,
              ub.email AS updated_by_email,
              db.first_name AS deleted_by_first_name,
              db.last_name AS deleted_by_last_name,
              db.email AS deleted_by_email
       FROM campaigns c
       LEFT JOIN categories cat ON cat.id = c.category_id
       JOIN users u ON u.id = c.organizer_id
       LEFT JOIN users ub ON ub.id = c.updated_by
       LEFT JOIN users db ON db.id = c.deleted_by
       WHERE c.id = $1`,
      [result.rows[0].id]
    );

    return res.json({ fundraiser: mapAdminFundraiser(row.rows[0]) });
  }
);

/** Verification "request changes": message the organizer only — the fundraiser status is untouched. */
router.post(
  '/fundraisers/:id/request-changes',
  requireStaff,
  [
    body('message')
      .trim()
      .isLength({ min: 10, max: 2000 })
      .withMessage('Describe the changes needed (at least 10 characters)'),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ error: errors.array()[0].msg, errors: errors.array() });
    }

    const found = await db.query(
      `SELECT c.title, u.id, u.phone, u.email, u.first_name, u.is_active
       FROM campaigns c JOIN users u ON u.id = c.organizer_id
       WHERE c.id = $1`,
      [req.params.id]
    );
    const row = found.rows[0];
    if (!row) return res.status(404).json({ error: 'Fundraiser not found' });
    if (!row.is_active) {
      return res.status(409).json({ error: 'The organizer account is deactivated' });
    }

    const body = [
      `Hello${row.first_name ? ` ${row.first_name}` : ''},`,
      '',
      `Our team reviewed your fundraiser “${row.title}” and asks for the following changes before we can verify it:`,
      '',
      req.body.message.trim(),
      '',
      'Your fundraiser stays as it is in the meantime. Edit it from My fundraisers, and reply via the Contact page if you have questions.',
      '',
      '— huluFund',
    ].join('\n');

    const noticeId = await sendUserNotice({ user: row, body });
    return res.status(201).json({ ok: true, noticeId });
  }
);

/* ── Reports ───────────────────────────────────────────────────────────── */

router.get(
  '/reports',
  requireStaff,
  [
    query('status').optional().isIn([...REPORT_STATUSES, 'all']),
    query('targetType').optional().isIn(['fundraiser', 'campaign', 'comment', 'all']),
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
  ],
  async (req, res) => {
    const page = Number(req.query.page || 1);
    const limit = Number(req.query.limit || 25);
    const offset = (page - 1) * limit;
    const params = [];
    let where = 'TRUE';

    if (req.query.status && req.query.status !== 'all') {
      params.push(req.query.status);
      where += ` AND r.status = $${params.length}`;
    }
    if (req.query.targetType && req.query.targetType !== 'all') {
      const targetType =
        req.query.targetType === 'campaign' ? 'fundraiser' : req.query.targetType;
      params.push(targetType);
      where += ` AND r.target_type = $${params.length}`;
    }

    params.push(limit, offset);
    const result = await db.query(
      `SELECT r.*,
              COALESCE(r.campaign_id, cm.campaign_id) AS resolved_campaign_id,
              cm.campaign_id AS comment_campaign_id,
              cm.body AS comment_body, cm.is_hidden AS comment_is_hidden, cm.ref AS comment_ref,
              cm.created_at AS comment_created_at,
              cm.user_id AS comment_author_id,
              cu.first_name AS comment_author_first_name,
              cu.last_name AS comment_author_last_name,
              cu.email AS comment_author_email,
              c.title AS campaign_title, c.slug AS campaign_slug, c.ref AS campaign_ref,
              c.status AS campaign_status,
              ru.first_name AS reporter_first_name, ru.last_name AS reporter_last_name,
              ru.email AS reporter_email,
              rv.first_name AS reviewer_first_name, rv.last_name AS reviewer_last_name
       FROM content_reports r
       LEFT JOIN comments cm ON cm.id = r.comment_id
       LEFT JOIN campaigns c ON c.id = COALESCE(r.campaign_id, cm.campaign_id)
       LEFT JOIN users cu ON cu.id = cm.user_id
       LEFT JOIN users ru ON ru.id = r.reporter_id
       LEFT JOIN users rv ON rv.id = r.reviewed_by
       WHERE ${where}
       ORDER BY
         CASE r.status WHEN 'pending' THEN 0 WHEN 'under_review' THEN 1 ELSE 2 END,
         r.created_at DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );

    const count = await db.query(
      `SELECT COUNT(*)::int AS total FROM content_reports r WHERE ${where}`,
      params.slice(0, -2)
    );

    return res.json({
      reports: result.rows.map(mapReport),
      pagination: { page, limit, total: count.rows[0].total },
    });
  }
);

const REPORT_DETAIL_SQL = `SELECT r.*,
              COALESCE(r.campaign_id, cm.campaign_id) AS resolved_campaign_id,
              cm.campaign_id AS comment_campaign_id,
              cm.body AS comment_body, cm.is_hidden AS comment_is_hidden, cm.ref AS comment_ref,
              cm.created_at AS comment_created_at,
              cm.user_id AS comment_author_id,
              cu.first_name AS comment_author_first_name,
              cu.last_name AS comment_author_last_name,
              cu.email AS comment_author_email,
              c.title AS campaign_title, c.slug AS campaign_slug, c.ref AS campaign_ref,
              c.status AS campaign_status,
              ru.first_name AS reporter_first_name, ru.last_name AS reporter_last_name,
              ru.email AS reporter_email,
              rv.first_name AS reviewer_first_name, rv.last_name AS reviewer_last_name
       FROM content_reports r
       LEFT JOIN comments cm ON cm.id = r.comment_id
       LEFT JOIN campaigns c ON c.id = COALESCE(r.campaign_id, cm.campaign_id)
       LEFT JOIN users cu ON cu.id = cm.user_id
       LEFT JOIN users ru ON ru.id = r.reporter_id
       LEFT JOIN users rv ON rv.id = r.reviewed_by
       WHERE r.id = $1`;

router.get('/reports/:id', requireStaff, async (req, res) => {
  const result = await db.query(REPORT_DETAIL_SQL, [req.params.id]);
  if (!result.rows[0]) {
    return res.status(404).json({ error: 'Report not found' });
  }
  return res.json({ report: mapReport(result.rows[0]) });
});

router.patch(
  '/reports/:id',
  requireStaff,
  [
    body('status').optional().isIn(REPORT_STATUSES),
    body('resolutionNotes').optional({ nullable: true }).isString().isLength({ max: 2000 }),
    body('hideTarget').optional().isBoolean(),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const existing = await db.query(`SELECT * FROM content_reports WHERE id = $1`, [
      req.params.id,
    ]);
    const report = existing.rows[0];
    if (!report) return res.status(404).json({ error: 'Report not found' });

    if (req.body.hideTarget === true) {
      if (
        (report.target_type === 'fundraiser' || report.target_type === 'campaign') &&
        report.campaign_id
      ) {
        await db.query(
          `UPDATE campaigns SET
             status = 'removed',
             closed_by_staff = FALSE,
             updated_by = $2,
             updated_at = NOW()
           WHERE id = $1`,
          [report.campaign_id, req.user.id]
        );
      }
      if (report.target_type === 'comment' && report.comment_id) {
        await db.query(`UPDATE comments SET is_hidden = TRUE WHERE id = $1`, [
          report.comment_id,
        ]);
      }
    }
    if (req.body.hideTarget === false) {
      if (report.target_type === 'comment' && report.comment_id) {
        await db.query(`UPDATE comments SET is_hidden = FALSE WHERE id = $1`, [
          report.comment_id,
        ]);
      }
    }

    const previousStatus = report.status;
    const nextStatus = req.body.status || report.status;
    const shouldMarkReviewed = ['resolved', 'dismissed', 'under_review'].includes(nextStatus);

    await db.query(
      `UPDATE content_reports SET
         status = $1,
         resolution_notes = COALESCE($2, resolution_notes),
         reviewed_by = CASE WHEN $3 THEN $4 ELSE reviewed_by END,
         reviewed_at = CASE WHEN $3 THEN NOW() ELSE reviewed_at END
       WHERE id = $5`,
      [
        nextStatus,
        req.body.resolutionNotes === undefined ? null : req.body.resolutionNotes,
        shouldMarkReviewed,
        req.user.id,
        req.params.id,
      ]
    );

    try {
      await notifyReporterOfReportChange({
        report,
        nextStatus,
        previousStatus,
        hideTarget: req.body.hideTarget,
      });
    } catch (err) {
      console.error('Failed to notify reporter of report change:', err.message);
    }

    if (
      req.body.hideTarget === true &&
      (report.target_type === 'fundraiser' || report.target_type === 'campaign') &&
      report.campaign_id
    ) {
      await resolveOpenCampaignReports({
        campaignId: report.campaign_id,
        staffId: req.user.id,
        excludeReportId: report.id,
      });
    }

    const refreshed = await db.query(REPORT_DETAIL_SQL, [req.params.id]);

    return res.json({ report: mapReport(refreshed.rows[0]) });
  }
);

/* ── Comments ──────────────────────────────────────────────────────────── */

router.get(
  '/comments',
  requireStaff,
  [
    query('q').optional().isString(),
    query('hidden').optional().isIn(['true', 'false', 'all']),
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
  ],
  async (req, res) => {
    const page = Number(req.query.page || 1);
    const limit = Number(req.query.limit || 25);
    const offset = (page - 1) * limit;
    const params = [];
    let where = 'TRUE';

    if (req.query.hidden === 'true') where += ' AND cm.is_hidden = TRUE';
    if (req.query.hidden === 'false') where += ' AND cm.is_hidden = FALSE';
    if (req.query.q) {
      params.push(`%${req.query.q}%`);
      where += ` AND (cm.body ILIKE $${params.length} OR cm.ref ILIKE $${params.length})`;
    }

    params.push(limit, offset);
    const result = await db.query(
      `SELECT cm.*,
              c.title AS campaign_title, c.slug AS campaign_slug, c.ref AS campaign_ref,
              u.first_name, u.last_name, u.email,
              (SELECT COUNT(*)::int FROM content_reports r
               WHERE r.comment_id = cm.id AND r.status IN ('pending', 'under_review')) AS open_reports
       FROM comments cm
       JOIN campaigns c ON c.id = cm.campaign_id
       LEFT JOIN users u ON u.id = cm.user_id
       WHERE ${where}
       ORDER BY cm.created_at DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );

    const count = await db.query(
      `SELECT COUNT(*)::int AS total FROM comments cm WHERE ${where}`,
      params.slice(0, -2)
    );

    return res.json({
      comments: result.rows.map((row) => ({
        id: row.id,
        ref: row.ref,
        body: row.body,
        isHidden: Boolean(row.is_hidden),
        createdAt: row.created_at,
        openReports: Number(row.open_reports || 0),
        fundraiser: {
          id: row.campaign_id,
          ref: row.campaign_ref,
          title: row.campaign_title,
          slug: row.campaign_slug,
        },
        author: row.user_id
          ? {
              id: row.user_id,
              firstName: row.first_name,
              lastName: row.last_name,
              email: row.email,
            }
          : null,
      })),
      pagination: { page, limit, total: count.rows[0].total },
    });
  }
);

router.patch(
  '/comments/:id',
  requireStaff,
  [body('isHidden').isBoolean()],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const result = await db.query(
      `UPDATE comments SET is_hidden = $1 WHERE id = $2 RETURNING *`,
      [req.body.isHidden, req.params.id]
    );
    if (!result.rows[0]) {
      return res.status(404).json({ error: 'Comment not found' });
    }

    return res.json({
      comment: {
        id: result.rows[0].id,
        body: result.rows[0].body,
        isHidden: Boolean(result.rows[0].is_hidden),
        campaignId: result.rows[0].campaign_id,
        createdAt: result.rows[0].created_at,
      },
    });
  }
);

/* ── KYC ───────────────────────────────────────────────────────────────── */

router.get(
  '/kyc',
  requireStaff,
  [
    query('status').optional().isIn([
      'not_started',
      'pending',
      'approved',
      'rejected',
      'resubmit',
      'all',
    ]),
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
  ],
  async (req, res) => {
    const page = Number(req.query.page || 1);
    const limit = Number(req.query.limit || 25);
    const offset = (page - 1) * limit;
    const status = req.query.status || 'pending';
    const params = [];
    // Only members who submitted "Get verified" — never not_started placeholder rows
    let where = `k.status != 'not_started' AND k.submitted_at IS NOT NULL`;

    if (status !== 'all') {
      params.push(status);
      where += ` AND k.status = $${params.length}`;
    }

    params.push(limit, offset);
    const result = await db.query(
      `SELECT k.*,
              u.email AS user_email, u.first_name AS user_first_name,
              u.last_name AS user_last_name, u.phone AS user_phone, u.role AS user_role,
              u.is_verified AS user_is_verified
       FROM kyc_verifications k
       JOIN users u ON u.id = k.user_id
       WHERE ${where}
       ORDER BY
         CASE k.status WHEN 'pending' THEN 0 WHEN 'resubmit' THEN 1 ELSE 2 END,
         k.submitted_at DESC NULLS LAST,
         k.created_at DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );

    const count = await db.query(
      `SELECT COUNT(*)::int AS total FROM kyc_verifications k WHERE ${where}`,
      params.slice(0, -2)
    );

    return res.json({
      items: result.rows.map(mapKycAdmin),
      pagination: { page, limit, total: count.rows[0].total },
    });
  }
);

router.post(
  '/kyc/:userId/review',
  requireStaff,
  [
    body('status').isIn(KYC_REVIEW_STATUSES),
    body('rejectionReason').optional({ nullable: true }).isString().isLength({ max: 2000 }),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { status } = req.body;
    const rejectionReason = String(req.body.rejectionReason || '').trim();
    if (status !== 'approved' && !rejectionReason) {
      return res.status(400).json({
        error: 'Add a reason so the member knows what to fix.',
      });
    }

    const result = await db.query(
      `UPDATE kyc_verifications SET
         status = $1,
         rejection_reason = $2,
         reviewed_at = NOW(),
         reviewed_by = $3
       WHERE user_id = $4 AND submitted_at IS NOT NULL
       RETURNING *`,
      [status, status === 'approved' ? null : rejectionReason, req.user.id, req.params.userId]
    );

    if (!result.rows[0]) {
      return res.status(404).json({ error: 'No identity verification submission found for this user' });
    }

    await db.query(`UPDATE users SET is_verified = $1 WHERE id = $2`, [
      status === 'approved',
      req.params.userId,
    ]);

    const joined = await db.query(
      `SELECT k.*,
              u.email AS user_email, u.first_name AS user_first_name,
              u.last_name AS user_last_name, u.phone AS user_phone, u.role AS user_role,
              u.is_verified AS user_is_verified
       FROM kyc_verifications k
       JOIN users u ON u.id = k.user_id
       WHERE k.user_id = $1`,
      [req.params.userId]
    );

    return res.json({ kyc: mapKycAdmin(joined.rows[0]) });
  }
);

/* ── Contact messages ──────────────────────────────────────────────────── */

function mapContactMessage(row, replies = []) {
  const userId = row.user_id || null;
  const origin = row.origin || 'user';
  return {
    id: row.id,
    ref: row.ref || null,
    name: row.name,
    phone: row.phone,
    message: row.message,
    status: row.status,
    origin,
    relatedReportId: row.related_report_id || null,
    createdAt: row.created_at,
    replyCount: row.reply_count != null ? Number(row.reply_count) : replies.length,
    canReply: Boolean(userId) && origin === 'user',
    canEdit: origin === 'user',
    user: userId
      ? {
          id: userId,
          email: row.user_email || null,
          firstName: row.user_first_name || null,
          lastName: row.user_last_name || null,
        }
      : null,
    replies,
  };
}

function mapContactReply(row) {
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

async function loadContactReplies(messageId) {
  const result = await db.query(
    `SELECT r.*, u.first_name AS author_first_name, u.last_name AS author_last_name
     FROM contact_message_replies r
     JOIN users u ON u.id = r.author_id
     WHERE r.message_id = $1
     ORDER BY r.created_at ASC`,
    [messageId]
  );
  return result.rows.map(mapContactReply);
}

async function loadContactMessage(messageId) {
  const result = await db.query(
    `SELECT cm.*,
            u.email AS user_email,
            u.first_name AS user_first_name,
            u.last_name AS user_last_name
     FROM contact_messages cm
     LEFT JOIN users u ON u.id = cm.user_id
     WHERE cm.id = $1`,
    [messageId]
  );
  if (!result.rows[0]) return null;
  const replies = await loadContactReplies(messageId);
  return mapContactMessage(result.rows[0], replies);
}

router.get(
  '/contact',
  requireStaff,
  [
    query('status').optional().isIn([...CONTACT_STATUSES, 'all']),
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
  ],
  async (req, res) => {
    const page = Number(req.query.page || 1);
    const limit = Number(req.query.limit || 25);
    const offset = (page - 1) * limit;
    const params = [];
    let where = 'TRUE';

    // Staff inbox is for user-submitted contact forms only (not report notices).
    where += ` AND COALESCE(cm.origin, 'user') = 'user'`;

    if (req.query.status && req.query.status !== 'all') {
      params.push(req.query.status);
      where += ` AND cm.status = $${params.length}`;
    }

    params.push(limit, offset);
    const result = await db.query(
      `SELECT cm.*,
              u.email AS user_email,
              u.first_name AS user_first_name,
              u.last_name AS user_last_name,
              (SELECT COUNT(*)::int FROM contact_message_replies r WHERE r.message_id = cm.id) AS reply_count
       FROM contact_messages cm
       LEFT JOIN users u ON u.id = cm.user_id
       WHERE ${where}
       ORDER BY
         CASE cm.status WHEN 'new' THEN 0 WHEN 'read' THEN 1 ELSE 2 END,
         cm.created_at DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );
    const count = await db.query(
      `SELECT COUNT(*)::int AS total FROM contact_messages cm WHERE ${where}`,
      params.slice(0, -2)
    );

    return res.json({
      messages: result.rows.map((row) => mapContactMessage(row)),
      pagination: { page, limit, total: count.rows[0].total },
    });
  }
);

router.get('/contact/:id', requireStaff, async (req, res) => {
  const message = await loadContactMessage(req.params.id);
  if (!message) return res.status(404).json({ error: 'Message not found' });
  return res.json({ message });
});

router.patch(
  '/contact/:id',
  requireStaff,
  [body('status').isIn(CONTACT_STATUSES)],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const existing = await db.query(`SELECT origin FROM contact_messages WHERE id = $1`, [
      req.params.id,
    ]);
    if (!existing.rows[0]) {
      return res.status(404).json({ error: 'Message not found' });
    }
    if (existing.rows[0].origin === 'admin_notice') {
      return res.status(403).json({ error: 'Automatic huluFund notices cannot be edited' });
    }

    await db.query(`UPDATE contact_messages SET status = $1 WHERE id = $2`, [
      req.body.status,
      req.params.id,
    ]);

    const message = await loadContactMessage(req.params.id);
    return res.json({ message });
  }
);

router.post(
  '/contact/:id/reply',
  requireStaff,
  [body('body').trim().isLength({ min: 1, max: 5000 }).withMessage('Reply text is required')],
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

    const existing = await db.query(`SELECT * FROM contact_messages WHERE id = $1`, [
      req.params.id,
    ]);
    const parent = existing.rows[0];
    if (!parent) {
      return res.status(404).json({ error: 'Message not found' });
    }
    if (parent.origin === 'admin_notice') {
      return res.status(403).json({ error: 'Automatic huluFund notices cannot be replied to' });
    }
    if (!parent.user_id) {
      return res.status(400).json({
        error:
          'Replies are only allowed for messages from signed-in users. Guest messages cannot receive in-app replies.',
      });
    }

    const replyBody = req.body.body.trim();
    const inserted = await db.query(
      `INSERT INTO contact_message_replies (message_id, author_id, body)
       VALUES ($1, $2, $3)
       RETURNING id, created_at`,
      [req.params.id, req.user.id, replyBody]
    );

    await db.query(
      `UPDATE contact_messages
       SET status = 'replied',
           unread_for_user = TRUE,
           user_read_at = NULL
       WHERE id = $1 AND status != 'archived'`,
      [req.params.id]
    );

    console.log(
      `[contact-reply] user=${parent.user_id} to=${parent.phone} name=${parent.name} replyId=${inserted.rows[0].id}`
    );

    const message = await loadContactMessage(req.params.id);
    return res.status(201).json({
      message,
      reply: message.replies.find((r) => r.id === inserted.rows[0].id),
    });
  }
);

module.exports = router;
