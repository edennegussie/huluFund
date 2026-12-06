const bcrypt = require('bcryptjs');
const db = require('./config/db');
const { shouldSeedDemoData } = require('./config/env');
const { RECEIVING_PLATFORMS } = require('./utils/receivingAccounts');

async function waitForDb(retries = 30) {
  for (let i = 0; i < retries; i += 1) {
    try {
      await db.query('SELECT 1');
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
  throw new Error('Database not ready');
}

async function ensureProfileColumns() {
  await db.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS bio TEXT`);
  await db.query(
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS profile_visibility VARCHAR(20) NOT NULL DEFAULT 'private'`
  );
}

async function ensureCampaignLocationCommunity() {
  await db.query(
    `ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS location_community VARCHAR(150)`
  );
}

async function ensureCampaignCategoryOther() {
  await db.query(
    `ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS category_other VARCHAR(150)`
  );
}

async function ensureVerificationDocsTable() {
  await db.query(`
    CREATE TABLE IF NOT EXISTS campaign_verification_docs (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      campaign_id UUID NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
      file_url TEXT NOT NULL,
      file_name VARCHAR(255),
      mime_type VARCHAR(100),
      file_size INTEGER,
      sort_order INT NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await db.query(`
    CREATE INDEX IF NOT EXISTS idx_campaign_verification_docs_campaign
    ON campaign_verification_docs(campaign_id)
  `);
  await db.query(`
    ALTER TABLE campaign_verification_docs
    ADD COLUMN IF NOT EXISTS is_public BOOLEAN NOT NULL DEFAULT FALSE
  `);
}

async function ensureUserMessagesTables() {
  await db.query(`
    CREATE TABLE IF NOT EXISTS user_conversations (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_low_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      user_high_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      campaign_id UUID REFERENCES campaigns(id) ON DELETE SET NULL,
      last_message_at TIMESTAMPTZ,
      last_message_preview TEXT,
      low_last_read_at TIMESTAMPTZ,
      high_last_read_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT user_conversations_ordered CHECK (user_low_id < user_high_id),
      CONSTRAINT user_conversations_pair UNIQUE (user_low_id, user_high_id)
    )
  `);
  await db.query(`
    CREATE TABLE IF NOT EXISTS user_messages (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      conversation_id UUID NOT NULL REFERENCES user_conversations(id) ON DELETE CASCADE,
      sender_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      body TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await db.query(`
    CREATE INDEX IF NOT EXISTS idx_user_conversations_low
    ON user_conversations (user_low_id, last_message_at DESC NULLS LAST)
  `);
  await db.query(`
    CREATE INDEX IF NOT EXISTS idx_user_conversations_high
    ON user_conversations (user_high_id, last_message_at DESC NULLS LAST)
  `);
  await db.query(`
    CREATE INDEX IF NOT EXISTS idx_user_messages_conversation
    ON user_messages (conversation_id, created_at ASC)
  `);
}

async function ensureContactMessagesTable() {
  await db.query(`
    CREATE TABLE IF NOT EXISTS contact_messages (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID REFERENCES users(id) ON DELETE SET NULL,
      name VARCHAR(120) NOT NULL,
      phone VARCHAR(40) NOT NULL,
      message TEXT NOT NULL,
      status VARCHAR(30) NOT NULL DEFAULT 'new',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await db.query(
    `ALTER TABLE contact_messages
     ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES users(id) ON DELETE SET NULL`
  );
  await db.query(
    `ALTER TABLE contact_messages
     ADD COLUMN IF NOT EXISTS origin VARCHAR(30) NOT NULL DEFAULT 'user'`
  );
  await db.query(
    `ALTER TABLE contact_messages
     ADD COLUMN IF NOT EXISTS unread_for_user BOOLEAN NOT NULL DEFAULT FALSE`
  );
  await db.query(
    `ALTER TABLE contact_messages
     ADD COLUMN IF NOT EXISTS user_read_at TIMESTAMPTZ`
  );
  await db.query(`
    CREATE INDEX IF NOT EXISTS idx_contact_messages_user
    ON contact_messages (user_id, created_at DESC)
  `);
  await db.query(`
    CREATE INDEX IF NOT EXISTS idx_contact_messages_unread
    ON contact_messages (user_id)
    WHERE unread_for_user = TRUE
  `);
  await db.query(`
    CREATE INDEX IF NOT EXISTS idx_contact_messages_origin
    ON contact_messages (origin, created_at DESC)
  `);
  await db.query(`
    CREATE TABLE IF NOT EXISTS contact_message_replies (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      message_id UUID NOT NULL REFERENCES contact_messages(id) ON DELETE CASCADE,
      author_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      body TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await db.query(`
    CREATE INDEX IF NOT EXISTS idx_contact_message_replies_message
    ON contact_message_replies (message_id, created_at ASC)
  `);
}

async function ensureAuthOtpSupport() {
  await db.query(`ALTER TABLE users ALTER COLUMN email DROP NOT NULL`);
  await db.query(`ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL`);
  await db.query(
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS phone_verified BOOLEAN NOT NULL DEFAULT FALSE`
  );
  await db.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS users_phone_unique
    ON users (phone)
    WHERE phone IS NOT NULL AND phone <> ''
  `);
  await db.query(`
    CREATE TABLE IF NOT EXISTS auth_otps (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      channel VARCHAR(10) NOT NULL,
      destination VARCHAR(255) NOT NULL,
      purpose VARCHAR(30) NOT NULL DEFAULT 'signup',
      code_hash TEXT NOT NULL,
      first_name VARCHAR(100),
      last_name VARCHAR(100),
      locale VARCHAR(10),
      country_code CHAR(2),
      attempts INT NOT NULL DEFAULT 0,
      expires_at TIMESTAMPTZ NOT NULL,
      consumed_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await db.query(`
    CREATE INDEX IF NOT EXISTS idx_auth_otps_lookup
    ON auth_otps (destination, purpose, channel, created_at DESC)
  `);
}

async function ensureStaffRoles() {
  // Prefer checking pg_enum first — avoids unnecessary exclusive locks on the type.
  const existing = await db.query(
    `SELECT enumlabel FROM pg_enum e
     JOIN pg_type t ON t.oid = e.enumtypid
     WHERE t.typname = 'user_role'`
  );
  const labels = new Set(existing.rows.map((r) => r.enumlabel));
  if (!labels.has('member')) {
    await db.query(`ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'member'`);
  }
  if (!labels.has('manager')) {
    await db.query(`ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'manager'`);
  }
  if (!labels.has('super_admin')) {
    await db.query(`ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'super_admin'`);
  }
}

/** Public accounts are `member`. Campaign donate/organize is per-fundraiser, not account role. */
async function migratePublicAccountRoles() {
  await db.query(`ALTER TABLE users ALTER COLUMN role SET DEFAULT 'member'::user_role`);
  await db.query(
    `UPDATE users SET role = 'member'
     WHERE role IN ('donor', 'organizer')`
  );
}

async function dropCampaignIsHiddenFlag() {
  await db.query(`DROP INDEX IF EXISTS idx_campaigns_hidden`);
  await db.query(`ALTER TABLE campaigns DROP COLUMN IF EXISTS is_hidden`);
}

async function ensureCampaignSoftDelete() {
  await db.query(`ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ`);
  await db.query(
    `CREATE INDEX IF NOT EXISTS idx_campaigns_deleted ON campaigns (deleted_at) WHERE deleted_at IS NOT NULL`
  );
}

async function ensureCampaignAuditActors() {
  await db.query(
    `ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS updated_by UUID REFERENCES users(id) ON DELETE SET NULL`
  );
  await db.query(
    `ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS deleted_by UUID REFERENCES users(id) ON DELETE SET NULL`
  );
  await db.query(
    `CREATE INDEX IF NOT EXISTS idx_campaigns_updated_by ON campaigns (updated_by) WHERE updated_by IS NOT NULL`
  );
  await db.query(
    `CREATE INDEX IF NOT EXISTS idx_campaigns_deleted_by ON campaigns (deleted_by) WHERE deleted_by IS NOT NULL`
  );
}

async function columnExists(table, column) {
  const result = await db.query(
    `SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = $1 AND column_name = $2`,
    [table, column]
  );
  return result.rows.length > 0;
}

async function ensureCampaignIsVerified() {
  if (await columnExists('campaigns', 'is_verified')) return;
  await db.query(
    `ALTER TABLE campaigns ADD COLUMN is_verified BOOLEAN NOT NULL DEFAULT FALSE`
  );
  // One-time backfill when the column is introduced: live fundraisers were already
  // staff-approved via status. Never re-run, or it would undo staff clearing verification.
  await db.query(`UPDATE campaigns SET is_verified = TRUE WHERE status = 'active'`);
}

/** Staff closures lock the fundraiser status from organizers. */
async function ensureCampaignStaffLock() {
  await db.query(
    `ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS closed_by_staff BOOLEAN NOT NULL DEFAULT FALSE`
  );
}

async function ensureRefreshTokensTable() {
  await db.query(`
    CREATE TABLE IF NOT EXISTS refresh_tokens (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash CHAR(64) NOT NULL UNIQUE,
      expires_at TIMESTAMPTZ NOT NULL,
      revoked_at TIMESTAMPTZ,
      replaced_by UUID REFERENCES refresh_tokens(id) ON DELETE SET NULL,
      user_agent VARCHAR(255),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await db.query(
    `CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user ON refresh_tokens(user_id) WHERE revoked_at IS NULL`
  );
  await db.query(`DELETE FROM refresh_tokens WHERE expires_at < NOW() - INTERVAL '30 days'`);
}

/** Payout accounts / withdrawals were never part of the product (huluFund does not hold funds). */
async function dropUnusedTables() {
  await db.query(`DROP TABLE IF EXISTS withdrawals`);
  await db.query(`DROP TABLE IF EXISTS payout_accounts`);
  await db.query(`DROP TYPE IF EXISTS withdrawal_status`);
  await db.query(`DROP TYPE IF EXISTS payout_account_type`);
}

async function addConstraintIfMissing(table, name, definition) {
  const exists = await db.query(`SELECT 1 FROM pg_constraint WHERE conname = $1`, [name]);
  if (exists.rows.length) return;
  await db.query(`ALTER TABLE ${table} ADD CONSTRAINT ${name} ${definition} NOT VALID`);
}

/** Integrity rules for free-text status/type columns (NOT VALID: legacy rows never block boot). */
async function ensureIntegrityConstraints() {
  await addConstraintIfMissing(
    'content_reports',
    'content_reports_target_type_check',
    `CHECK (target_type IN ('fundraiser', 'comment'))`
  );
  await addConstraintIfMissing(
    'content_reports',
    'content_reports_target_ref_check',
    `CHECK (
      (target_type = 'fundraiser' AND campaign_id IS NOT NULL AND comment_id IS NULL)
      OR (target_type = 'comment' AND comment_id IS NOT NULL)
    )`
  );
  await addConstraintIfMissing(
    'content_reports',
    'content_reports_status_check',
    `CHECK (status IN ('pending', 'under_review', 'resolved', 'dismissed'))`
  );
  await addConstraintIfMissing(
    'contact_messages',
    'contact_messages_status_check',
    `CHECK (status IN ('new', 'read', 'replied', 'archived'))`
  );
  await addConstraintIfMissing(
    'contact_messages',
    'contact_messages_origin_check',
    `CHECK (origin IN ('user', 'admin_notice'))`
  );
  await addConstraintIfMissing(
    'campaign_media',
    'campaign_media_type_check',
    `CHECK (media_type IN ('image', 'youtube'))`
  );
  await addConstraintIfMissing(
    'campaigns',
    'campaigns_totals_check',
    `CHECK (amount_raised >= 0 AND donor_count >= 0)`
  );
  await addConstraintIfMissing(
    'users',
    'users_profile_visibility_check',
    `CHECK (profile_visibility IN ('private', 'public'))`
  );
  await addConstraintIfMissing(
    'users',
    'users_locale_check',
    `CHECK (locale IN ('en', 'am', 'om'))`
  );
}

async function ensureUserIsVerified() {
  if (await columnExists('users', 'is_verified')) return;
  await db.query(
    `ALTER TABLE users ADD COLUMN is_verified BOOLEAN NOT NULL DEFAULT FALSE`
  );
  // One-time: mirror prior KYC approvals onto the staff-verified flag.
  await db.query(
    `UPDATE users u
     SET is_verified = TRUE
     FROM kyc_verifications k
     WHERE k.user_id = u.id
       AND k.status = 'approved'
       AND u.is_verified = FALSE`
  );
}

async function ensureUserDeactivationAudit() {
  await db.query(
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS deactivated_at TIMESTAMPTZ`
  );
  await db.query(
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS deactivated_by UUID REFERENCES users(id) ON DELETE SET NULL`
  );
  await db.query(
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS updated_by UUID REFERENCES users(id) ON DELETE SET NULL`
  );
  await db.query(`
    CREATE INDEX IF NOT EXISTS idx_users_deactivated
    ON users (deactivated_at DESC NULLS LAST)
    WHERE is_active = FALSE
  `);
  // Backfill timestamp for already-inactive members so the deactivated list is usable.
  await db.query(
    `UPDATE users
     SET deactivated_at = COALESCE(deactivated_at, updated_at, created_at)
     WHERE is_active = FALSE AND deactivated_at IS NULL`
  );
  // Self-deactivations stamped the member as deactivated_by — clear those so staff actors stay distinct.
  await db.query(
    `UPDATE users
     SET deactivated_by = NULL
     WHERE is_active = FALSE
       AND deactivated_by IS NOT NULL
       AND deactivated_by = id`
  );
}

async function dropCampaignUrgentFlag() {
  await db.query(`ALTER TABLE campaigns DROP COLUMN IF EXISTS is_urgent`);
}

/** Upsert the full category catalog (schema seed + extras) so empty DBs are complete. */
async function ensureFundraiserCategories() {
  const categories = [
    ['medical', 'Medical', 'ሕክምና', 'Fayyaa', 'Medical bills and health emergencies', 'heart-pulse', 1],
    ['emergency', 'Emergency', 'አደጋ', 'Balaa Tasaa', 'Urgent crisis support', 'alert', 2],
    ['education', 'Education', 'ትምህርት', 'Barnoota', 'School fees and learning support', 'book', 3],
    ['memorial', 'Memorial', 'መታሰቢያ', 'Yaadannoo', 'Funeral and remembrance costs', 'candle', 4],
    ['animals', 'Animals', 'እንስሳት', 'Bineensota', 'Pets and animal rescue', 'paw', 5],
    ['business', 'Business', 'ንግድ', 'Daldala', 'Small business and startups', 'briefcase', 6],
    ['community', 'Community', 'ማህበረሰብ', 'Hawaasa', 'Neighborhood and community projects', 'users', 7],
    ['creative', 'Creative', 'ፈጠራ', 'Uumama', 'Arts, music, and creative work', 'palette', 8],
    ['family', 'Family', 'ቤተሰብ', 'Maatii', 'Family support and celebrations', 'home', 9],
    [
      'corridor-development',
      'Corridor Development',
      'የኮሪዶር ልማት',
      'Guddina Kooriidooraa',
      'Corridor and infrastructure development projects',
      'map',
      10,
    ],
    [
      'church',
      'Church',
      'ቤተ ክርስቲያን',
      'Waldaa Kiristaanaa',
      'Church buildings, ministries, and congregations',
      'church',
      11,
    ],
    [
      'mosque',
      'Mosque',
      'መስጊድ',
      'Masjiida',
      'Mosque buildings, communities, and faith projects',
      'mosque',
      12,
    ],
    [
      'non-profit',
      'Non-profit',
      'ለትርፍ ያልተቋቋመ',
      "Dhaabbata Bu'aa Hin Barbaadne",
      'Non-profit and charitable organizations',
      'heart-handshake',
      13,
    ],
    ['other', 'Other', 'ሌላ', 'Kan biroo', 'Everything else', 'sparkles', 14],
  ];

  for (const row of categories) {
    await db.query(
      `INSERT INTO categories (slug, name_en, name_am, name_om, description_en, icon, sort_order)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (slug) DO UPDATE SET
         name_en = EXCLUDED.name_en,
         name_am = EXCLUDED.name_am,
         name_om = EXCLUDED.name_om,
         description_en = EXCLUDED.description_en,
         icon = EXCLUDED.icon,
         sort_order = EXCLUDED.sort_order,
         is_active = TRUE`,
      row
    );
  }
}

/** Ensure campaign_status enum matches product statuses (incl. paused/hidden). */
async function migrateCampaignStatuses() {
  const existing = await db.query(
    `SELECT enumlabel FROM pg_enum e
     JOIN pg_type t ON t.oid = e.enumtypid
     WHERE t.typname = 'campaign_status'`
  );
  if (!existing.rows.length) return;

  const labels = new Set(existing.rows.map((r) => r.enumlabel));
  const desired = [
    'draft',
    'active',
    'paused',
    'hidden',
    'completed',
    'closed',
    'under_review',
    'removed',
  ];
  const hasLegacyDeleted = labels.has('deleted');
  const missingDesired = desired.some((v) => !labels.has(v));
  const hasExtras = [...labels].some((v) => !desired.includes(v));

  if (!hasLegacyDeleted && !missingDesired && !hasExtras) return;

  await db.query(`ALTER TYPE campaign_status RENAME TO campaign_status_old`);
  await db.query(`
    CREATE TYPE campaign_status AS ENUM (
      'draft',
      'active',
      'paused',
      'hidden',
      'completed',
      'closed',
      'under_review',
      'removed'
    )
  `);
  await db.query(`ALTER TABLE campaigns ALTER COLUMN status DROP DEFAULT`);
  await db.query(`
    ALTER TABLE campaigns
    ALTER COLUMN status TYPE campaign_status
    USING (
      CASE status::text
        WHEN 'deleted' THEN 'removed'
        WHEN 'paused' THEN 'paused'
        WHEN 'hidden' THEN 'hidden'
        WHEN 'closed' THEN 'closed'
        WHEN 'under_review' THEN 'under_review'
        WHEN 'removed' THEN 'removed'
        WHEN 'draft' THEN 'draft'
        WHEN 'active' THEN 'active'
        WHEN 'completed' THEN 'completed'
        ELSE 'draft'
      END
    )::campaign_status
  `);
  await db.query(
    `ALTER TABLE campaigns ALTER COLUMN status SET DEFAULT 'draft'::campaign_status`
  );
  await db.query(`DROP TYPE campaign_status_old`);
}

/** Product API uses target_type `fundraiser`; legacy rows may still say `campaign`. */
async function migrateContentReportsTargetTypeToFundraiser() {
  const legacyRows = await db.query(
    `SELECT 1 FROM content_reports WHERE target_type = 'campaign' LIMIT 1`
  );
  const typeCheck = await db.query(
    `SELECT pg_get_constraintdef(oid) AS def
     FROM pg_constraint
     WHERE conname = 'content_reports_target_type_check'`
  );
  const needsMigration =
    legacyRows.rows.length > 0 || typeCheck.rows[0]?.def?.includes("'campaign'");
  if (!needsMigration) return;

  await db.query(
    `ALTER TABLE content_reports DROP CONSTRAINT IF EXISTS content_reports_target_type_check`
  );
  await db.query(
    `ALTER TABLE content_reports DROP CONSTRAINT IF EXISTS content_reports_target_ref_check`
  );
  await db.query(`DROP INDEX IF EXISTS content_reports_unique_user_campaign`);
  await db.query(
    `UPDATE content_reports SET target_type = 'fundraiser' WHERE target_type = 'campaign'`
  );
  await db.query(`
    ALTER TABLE content_reports ADD CONSTRAINT content_reports_target_type_check
    CHECK (target_type IN ('fundraiser', 'comment'))
  `);
  await db.query(`
    ALTER TABLE content_reports ADD CONSTRAINT content_reports_target_ref_check
    CHECK (
      (target_type = 'fundraiser' AND campaign_id IS NOT NULL AND comment_id IS NULL)
      OR (target_type = 'comment' AND comment_id IS NOT NULL)
    )
  `);
  await db.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS content_reports_unique_user_campaign
    ON content_reports (reporter_id, campaign_id)
    WHERE reporter_id IS NOT NULL AND target_type = 'fundraiser'
  `);
}

async function ensureContentReportsTable() {
  await db.query(`
    CREATE TABLE IF NOT EXISTS content_reports (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      target_type VARCHAR(20) NOT NULL,
      campaign_id UUID REFERENCES campaigns(id) ON DELETE CASCADE,
      comment_id UUID REFERENCES comments(id) ON DELETE CASCADE,
      reporter_id UUID REFERENCES users(id) ON DELETE SET NULL,
      reason VARCHAR(40) NOT NULL,
      details TEXT,
      status VARCHAR(30) NOT NULL DEFAULT 'pending',
      resolution_notes TEXT,
      reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
      reviewed_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await db.query(`
    ALTER TABLE content_reports
    ALTER COLUMN status SET DEFAULT 'pending'
  `);
  await db.query(`
    UPDATE content_reports SET status = 'pending' WHERE status = 'open'
  `);
  await db.query(`
    UPDATE content_reports SET status = 'under_review' WHERE status = 'reviewing'
  `);
  await db.query(
    `ALTER TABLE content_reports ADD COLUMN IF NOT EXISTS resolution_notes TEXT`
  );
  await db.query(
    `ALTER TABLE content_reports ADD COLUMN IF NOT EXISTS reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL`
  );
  await db.query(
    `ALTER TABLE content_reports ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ`
  );
  await db.query(`
    CREATE INDEX IF NOT EXISTS idx_content_reports_campaign
    ON content_reports (campaign_id, created_at DESC)
  `);
  await db.query(`
    CREATE INDEX IF NOT EXISTS idx_content_reports_comment
    ON content_reports (comment_id, created_at DESC)
  `);
  await db.query(`
    CREATE INDEX IF NOT EXISTS idx_content_reports_status
    ON content_reports (status, created_at DESC)
  `);
  await db.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS content_reports_unique_user_campaign
    ON content_reports (reporter_id, campaign_id)
    WHERE reporter_id IS NOT NULL AND target_type = 'fundraiser'
  `);
  await db.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS content_reports_unique_user_comment
    ON content_reports (reporter_id, comment_id)
    WHERE reporter_id IS NOT NULL AND target_type = 'comment'
  `);
  await db.query(
    `ALTER TABLE contact_messages
     ADD COLUMN IF NOT EXISTS related_report_id UUID REFERENCES content_reports(id) ON DELETE SET NULL`
  );
  /* Normalize report-status notices so the inbox labels them as huluFund */
  await db.query(`
    UPDATE contact_messages
    SET origin = 'admin_notice',
        name = 'huluFund'
    WHERE related_report_id IS NOT NULL
       OR origin = 'admin_notice'
  `);
}

async function ensureCommentRepliesAndLikes() {
  await db.query(`
    ALTER TABLE comments
    ADD COLUMN IF NOT EXISTS parent_id UUID REFERENCES comments(id) ON DELETE CASCADE
  `);
  await db.query(`
    CREATE INDEX IF NOT EXISTS idx_comments_campaign
    ON comments (campaign_id, created_at DESC)
  `);
  await db.query(`
    CREATE INDEX IF NOT EXISTS idx_comments_parent
    ON comments (parent_id, created_at ASC)
  `);
  await db.query(`
    CREATE TABLE IF NOT EXISTS comment_likes (
      comment_id UUID NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (comment_id, user_id)
    )
  `);
  await db.query(`
    CREATE INDEX IF NOT EXISTS idx_comment_likes_user
    ON comment_likes (user_id, created_at DESC)
  `);
}

async function ensureApiRequestLogsTable() {
  await db.query(`
    CREATE TABLE IF NOT EXISTS api_request_logs (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      request_id VARCHAR(64) NOT NULL DEFAULT gen_random_uuid()::text,
      requester_id UUID REFERENCES users(id) ON DELETE SET NULL,
      requester_name VARCHAR(200),
      requester_email CITEXT,
      requester_role VARCHAR(40),
      method VARCHAR(16) NOT NULL,
      path TEXT NOT NULL,
      route_path TEXT,
      query_params JSONB,
      status_code INT,
      duration_ms NUMERIC(12, 2),
      aborted BOOLEAN NOT NULL DEFAULT FALSE,
      ip_address VARCHAR(64),
      user_agent TEXT,
      origin TEXT,
      referer TEXT,
      content_type VARCHAR(200),
      error_message TEXT,
      response_size_bytes INT,
      request_body JSONB,
      response_body JSONB,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  const columns = [
    ['request_id', `VARCHAR(64) NOT NULL DEFAULT gen_random_uuid()::text`],
    ['requester_email', `CITEXT`],
    ['requester_role', `VARCHAR(40)`],
    ['route_path', `TEXT`],
    ['query_params', `JSONB`],
    ['duration_ms', `NUMERIC(12, 2)`],
    ['aborted', `BOOLEAN NOT NULL DEFAULT FALSE`],
    ['ip_address', `VARCHAR(64)`],
    ['user_agent', `TEXT`],
    ['origin', `TEXT`],
    ['referer', `TEXT`],
    ['content_type', `VARCHAR(200)`],
    ['error_message', `TEXT`],
    ['response_size_bytes', `INT`],
  ];
  for (const [name, type] of columns) {
    await db.query(
      `ALTER TABLE api_request_logs ADD COLUMN IF NOT EXISTS ${name} ${type}`
    );
  }

  await db.query(`
    CREATE INDEX IF NOT EXISTS idx_api_request_logs_created
    ON api_request_logs (created_at DESC)
  `);
  await db.query(`
    CREATE INDEX IF NOT EXISTS idx_api_request_logs_requester
    ON api_request_logs (requester_id, created_at DESC)
  `);
  await db.query(`
    CREATE INDEX IF NOT EXISTS idx_api_request_logs_path
    ON api_request_logs (route_path, created_at DESC)
  `);
  await db.query(`
    CREATE INDEX IF NOT EXISTS idx_api_request_logs_status
    ON api_request_logs (status_code, created_at DESC)
  `);
  await db.query(`
    CREATE INDEX IF NOT EXISTS idx_api_request_logs_request_id
    ON api_request_logs (request_id)
  `);
}

async function ensureTimestamps() {
  await db.query(`
    CREATE OR REPLACE FUNCTION set_updated_at()
    RETURNS TRIGGER AS $$
    BEGIN
      NEW.updated_at = NOW();
      RETURN NEW;
    END;
    $$ LANGUAGE plpgsql
  `);

  const tables = [
    'users',
    'kyc_verifications',
    'categories',
    'campaigns',
    'campaign_verification_docs',
    'campaign_media',
    'donations',
    'campaign_updates',
    'comments',
    'comment_likes',
    'shares',
    'contact_messages',
    'contact_message_replies',
    'user_conversations',
    'user_messages',
    'content_reports',
    'auth_otps',
    'refresh_tokens',
    'api_request_logs',
    'user_receiving_accounts',
    'campaign_receiving_accounts',
  ];

  // Drop obsolete short trigger names from earlier schema versions.
  const legacyTriggers = [
    ['trg_kyc_updated', 'kyc_verifications'],
    ['trg_updates_updated', 'campaign_updates'],
  ];
  for (const [name, table] of legacyTriggers) {
    const exists = await db.query(`SELECT to_regclass($1) AS reg`, [`public.${table}`]);
    if (!exists.rows[0]?.reg) continue;
    await db.query(`DROP TRIGGER IF EXISTS ${name} ON ${table}`);
  }

  for (const table of tables) {
    const exists = await db.query(`SELECT to_regclass($1) AS reg`, [`public.${table}`]);
    if (!exists.rows[0]?.reg) continue;

    await db.query(
      `ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
    );

    const hadUpdatedAt = await db.query(
      `SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = $1 AND column_name = 'updated_at'`,
      [table]
    );
    await db.query(
      `ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
    );
    if (!hadUpdatedAt.rows.length) {
      await db.query(`UPDATE ${table} SET updated_at = created_at`);
    }

    const triggerName = `trg_${table}_updated`;
    await db.query(`DROP TRIGGER IF EXISTS ${triggerName} ON ${table}`);
    await db.query(`
      CREATE TRIGGER ${triggerName}
      BEFORE UPDATE ON ${table}
      FOR EACH ROW EXECUTE PROCEDURE set_updated_at()
    `);
  }
}

/** Idempotent schema migrations — safe to run on every API start. */
/** Human-readable references (like order numbers) for support and debugging, e.g. FR-100023. */
const REFERENCE_PREFIXES = {
  users: 'USR',
  campaigns: 'FR',
  donations: 'DON',
  content_reports: 'RPT',
  contact_messages: 'MSG',
  kyc_verifications: 'KYC',
  comments: 'CMT',
  campaign_updates: 'UPD',
  user_conversations: 'CNV',
};

async function ensureUserUrlKeys() {
  await db.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS url_key VARCHAR(24)`);
  await db.query(
    `UPDATE users
     SET url_key = 'u_' || encode(gen_random_bytes(10), 'hex')
     WHERE url_key IS NULL`
  );
  await db.query(
    `ALTER TABLE users
     ALTER COLUMN url_key SET DEFAULT ('u_' || encode(gen_random_bytes(10), 'hex')),
     ALTER COLUMN url_key SET NOT NULL`
  );
  await db.query(`CREATE UNIQUE INDEX IF NOT EXISTS users_url_key_unique ON users(url_key)`);
}

async function ensureReferenceCodes() {
  for (const [table, prefix] of Object.entries(REFERENCE_PREFIXES)) {
    const seq = `${table}_ref_seq`;
    await db.query(`CREATE SEQUENCE IF NOT EXISTS ${seq} START 100001`);
    await db.query(`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS ref VARCHAR(20)`);
    await db.query(
      `UPDATE ${table} t SET ref = s.ref
       FROM (
         SELECT id, '${prefix}-' || nextval('${seq}') AS ref
         FROM (SELECT id FROM ${table} WHERE ref IS NULL ORDER BY created_at, id) ordered
       ) s
       WHERE t.id = s.id`
    );
    await db.query(
      `ALTER TABLE ${table} ALTER COLUMN ref SET DEFAULT ('${prefix}-' || nextval('${seq}'))`
    );
    await db.query(`ALTER TABLE ${table} ALTER COLUMN ref SET NOT NULL`);
    await db.query(`CREATE UNIQUE INDEX IF NOT EXISTS uq_${table}_ref ON ${table} (ref)`);
  }
}

/** Short share codes for fundraisers, e.g. https://hulufund.me/0eaec20c8. */
async function ensureCampaignShortCodes() {
  const randomCode = `substr(md5(gen_random_uuid()::text), 1, 9)`;
  await db.query(`ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS short_code VARCHAR(16)`);
  await db.query(`UPDATE campaigns SET short_code = ${randomCode} WHERE short_code IS NULL`);
  await db.query(`ALTER TABLE campaigns ALTER COLUMN short_code SET DEFAULT ${randomCode}`);
  await db.query(`ALTER TABLE campaigns ALTER COLUMN short_code SET NOT NULL`);
  await db.query(
    `CREATE UNIQUE INDEX IF NOT EXISTS uq_campaigns_short_code ON campaigns (short_code)`
  );
}

/**
 * Short link directory: code → long path on the web app (e.g. /fundraisers/<slug>).
 * Paths stay relative so links survive a change of web or short domain.
 */
async function ensureShortLinksTable() {
  await db.query(`
    CREATE TABLE IF NOT EXISTS short_links (
      code VARCHAR(16) PRIMARY KEY,
      target_path TEXT NOT NULL
        CHECK (target_path LIKE '/%' AND target_path NOT LIKE '//%'),
      campaign_id UUID UNIQUE REFERENCES campaigns(id) ON DELETE CASCADE,
      click_count INTEGER NOT NULL DEFAULT 0,
      last_clicked_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await db.query(`
    CREATE OR REPLACE FUNCTION create_campaign_short_link() RETURNS trigger AS $$
    BEGIN
      INSERT INTO short_links (code, target_path, campaign_id)
      VALUES (NEW.short_code, '/fundraisers/' || NEW.slug, NEW.id)
      ON CONFLICT DO NOTHING;
      RETURN NEW;
    END;
    $$ LANGUAGE plpgsql
  `);
  await db.query(`DROP TRIGGER IF EXISTS trg_campaign_short_link ON campaigns`);
  await db.query(`
    CREATE TRIGGER trg_campaign_short_link
    AFTER INSERT ON campaigns
    FOR EACH ROW EXECUTE FUNCTION create_campaign_short_link()
  `);
  await db.query(`
    INSERT INTO short_links (code, target_path, campaign_id)
    SELECT short_code, '/fundraisers/' || slug, id FROM campaigns
    ON CONFLICT DO NOTHING
  `);
}

/** Organizer receiving destinations (direct deposit rails — not platform payouts). */
async function ensureReceivingAccountsTables() {
  const platformValues = RECEIVING_PLATFORMS.map((platform) => `'${platform}'`).join(', ');
  await db.query(`
    CREATE TABLE IF NOT EXISTS user_receiving_accounts (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      platform VARCHAR(50) NOT NULL,
      account_number VARCHAR(100) NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT user_receiving_accounts_user_platform UNIQUE (user_id, platform)
    )
  `);
  await db.query(`
    CREATE INDEX IF NOT EXISTS idx_user_receiving_accounts_user
    ON user_receiving_accounts (user_id)
  `);
  await db.query(`
    DO $$
    BEGIN
      PERFORM pg_advisory_xact_lock(hashtext('hulufund_user_receiving_platforms'));
      IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'user_receiving_accounts_platform_check'
          AND pg_get_constraintdef(oid) LIKE '%dbe%'
      ) THEN
        ALTER TABLE user_receiving_accounts
          DROP CONSTRAINT IF EXISTS user_receiving_accounts_platform_check;
        ALTER TABLE user_receiving_accounts
          ADD CONSTRAINT user_receiving_accounts_platform_check
          CHECK (platform IN (${platformValues}));
      END IF;
    END
    $$;
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS campaign_receiving_accounts (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      campaign_id UUID NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
      platform VARCHAR(50) NOT NULL,
      account_number VARCHAR(100) NOT NULL,
      user_receiving_account_id UUID REFERENCES user_receiving_accounts(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT campaign_receiving_accounts_campaign_platform UNIQUE (campaign_id, platform)
    )
  `);
  await db.query(`
    CREATE INDEX IF NOT EXISTS idx_campaign_receiving_accounts_campaign
    ON campaign_receiving_accounts (campaign_id)
  `);
  await db.query(`
    DO $$
    BEGIN
      PERFORM pg_advisory_xact_lock(hashtext('hulufund_campaign_receiving_platforms'));
      IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'campaign_receiving_accounts_platform_check'
          AND pg_get_constraintdef(oid) LIKE '%dbe%'
      ) THEN
        ALTER TABLE campaign_receiving_accounts
          DROP CONSTRAINT IF EXISTS campaign_receiving_accounts_platform_check;
        ALTER TABLE campaign_receiving_accounts
          ADD CONSTRAINT campaign_receiving_accounts_platform_check
          CHECK (platform IN (${platformValues}));
      END IF;
    END
    $$;
  `);
}

async function runMigrations() {
  await ensureStaffRoles();
  await migratePublicAccountRoles();
  await ensureProfileColumns();
  await ensureCampaignLocationCommunity();
  await ensureCampaignCategoryOther();
  await dropCampaignIsHiddenFlag();
  await ensureCampaignSoftDelete();
  await ensureCampaignAuditActors();
  await ensureCampaignIsVerified();
  await ensureUserIsVerified();
  await ensureUserDeactivationAudit();
  await ensureFundraiserCategories();
  await dropCampaignUrgentFlag();
  await migrateCampaignStatuses();
  await ensureVerificationDocsTable();
  await ensureContactMessagesTable();
  await ensureUserMessagesTables();
  await ensureAuthOtpSupport();
  await ensureRefreshTokensTable();
  await ensureCampaignStaffLock();
  await dropUnusedTables();
  await ensureContentReportsTable();
  await migrateContentReportsTargetTypeToFundraiser();
  await ensureCommentRepliesAndLikes();
  await ensureApiRequestLogsTable();
  await ensureTimestamps();
  await ensureUserUrlKeys();
  await ensureReferenceCodes();
  await ensureCampaignShortCodes();
  await ensureShortLinksTable();
  await ensureReceivingAccountsTables();
  await ensureIntegrityConstraints();
  await db.query(`ALTER TABLE campaigns ALTER COLUMN currency SET DEFAULT 'ETB'`);

  await db.query(`ALTER TABLE donations ALTER COLUMN currency SET DEFAULT 'ETB'`);
  // USD is a supported fundraiser currency: never rewrite currencies or amounts on boot.
}

/** Arbitrary constant: serializes boot migrations when several API replicas start together. */
const MIGRATION_LOCK_KEY = 74_201_355;

async function runMigrationsLocked() {
  const client = await db.pool.connect();
  try {
    await client.query('SELECT pg_advisory_lock($1)', [MIGRATION_LOCK_KEY]);
    await runMigrations();
  } finally {
    await client.query('SELECT pg_advisory_unlock($1)', [MIGRATION_LOCK_KEY]).catch(() => {});
    client.release();
  }
}

const DEMO_PASSWORD = 'Password123!';

const DEMO_USERS = [
  {
    id: '55555555-5555-5555-5555-555555555555',
    email: 'mekdes@example.com',
    firstName: 'Mekdes',
    lastName: 'Alemu',
    phone: '+251911000005',
    locale: 'am',
    verified: true,
    bio: 'Market cooperative member and community volunteer in Addis Ababa.',
    avatar: 'https://images.pexels.com/photos/41153421/pexels-photo-41153421.jpeg?auto=compress&cs=tinysrgb&w=400',
  },
  {
    id: '66666666-6666-6666-6666-666666666666',
    email: 'abel@example.com',
    firstName: 'Abel',
    lastName: 'Tesfaye',
    phone: '+251911000006',
    locale: 'en',
    verified: true,
    bio: 'Family fundraiser and accessibility advocate based in Gondar.',
    avatar: 'https://images.pexels.com/photos/17815937/pexels-photo-17815937.jpeg?auto=compress&cs=tinysrgb&w=400',
  },
  {
    id: '77777777-7777-7777-7777-777777777777',
    email: 'hana@example.com',
    firstName: 'Hana',
    lastName: 'Mohammed',
    phone: '+251911000007',
    locale: 'om',
    verified: true,
    bio: 'Community development volunteer working with families in eastern Ethiopia.',
    avatar: 'https://images.pexels.com/photos/11576845/pexels-photo-11576845.jpeg?auto=compress&cs=tinysrgb&w=400',
  },
  {
    id: '88888888-8888-8888-8888-888888888888',
    email: 'samuel@example.com',
    firstName: 'Samuel',
    lastName: 'Girma',
    phone: '+251911000008',
    locale: 'en',
    verified: false,
    bio: 'Smallholder farmer and cooperative member from North Wollo.',
    avatar: 'https://images.pexels.com/photos/12344986/pexels-photo-12344986.jpeg?auto=compress&cs=tinysrgb&w=400',
  },
  {
    id: '99999999-9999-9999-9999-999999999999',
    email: 'rahel@example.com',
    firstName: 'Rahel',
    lastName: 'Kebede',
    phone: '+251911000009',
    locale: 'am',
    verified: true,
    bio: 'Public-health worker supporting rural clinics and schools.',
    avatar: 'https://images.pexels.com/photos/8248293/pexels-photo-8248293.jpeg?auto=compress&cs=tinysrgb&w=400',
  },
];

const DEMO_CAMPAIGNS = [
  {
    organizer: 'sara@example.com',
    category: 'medical',
    title: 'Help Liya recover after heart surgery',
    slug: 'help-liya-recover-after-surgery',
    summary: 'Fourteen-year-old Liya needs follow-up care, medicine, and physiotherapy in Addis Ababa.',
    story: `Liya is a bright 14-year-old from Addis Ababa who recently underwent urgent heart surgery. Her family covered the first hospital deposit with savings and help from relatives, but the remaining bill, medicine, transport, and rehabilitation are beyond what they can manage alone.\n\nThe goal includes six months of follow-up appointments, prescribed medication, physiotherapy, and nutritious food during recovery. Her mother will post receipts and progress updates as treatment continues.\n\nThis is a fictional demo based on common medical fundraising needs in Ethiopia. The photograph is illustrative.`,
    goal: 1200000,
    raised: 486500,
    donors: 86,
    image: 'https://images.pexels.com/photos/8248293/pexels-photo-8248293.jpeg?auto=compress&cs=tinysrgb&w=1200',
    beneficiaryType: 'someone_else',
    beneficiaryName: 'Liya Bekele',
    city: 'Addis Ababa',
    community: 'Yeka',
    verified: true,
    daysAgo: 18,
  },
  {
    organizer: 'mekdes@example.com',
    category: 'education',
    title: 'Keep 20 girls in school in Borana',
    slug: 'school-fees-for-20-girls-in-oromia',
    summary: 'School fees, uniforms, learning materials, and transport for girls at risk of dropping out.',
    story: `Twenty girls from pastoralist families in Borana are at risk of missing the coming school term because their households cannot cover fees, uniforms, exercise books, and transport.\n\nThe budget is based on current school estimates: ETB 18,000 per student for fees and materials, plus shared transport support for students who travel long distances. Funds will be paid directly to the school and local suppliers.\n\nThis is a fictional demo reflecting real barriers to girls’ education. The students pictured are illustrative and are not the named beneficiaries.`,
    goal: 620000,
    raised: 378250,
    donors: 129,
    image: 'https://images.pexels.com/photos/35305047/pexels-photo-35305047.jpeg?auto=compress&cs=tinysrgb&w=1200',
    beneficiaryType: 'charity',
    beneficiaryName: 'Borana Girls Education Circle',
    city: 'Yabello',
    community: 'Borana',
    verified: true,
    daysAgo: 27,
  },
  {
    organizer: 'abel@example.com',
    category: 'medical',
    title: 'Dialysis support for Ato Getachew',
    slug: 'dialysis-support-for-ato-getachew',
    summary: 'Three months of dialysis, laboratory tests, medicine, and travel from Debre Tabor to Bahir Dar.',
    story: `Ato Getachew is a 58-year-old father and carpenter living near Debre Tabor. After kidney failure, he now travels to Bahir Dar several times each week for dialysis.\n\nThe family’s income no longer covers treatment, laboratory tests, blood-pressure medicine, and transport. This fundraiser covers three months while relatives work on a longer-term care plan.\n\nThis is a fictional demo based on common treatment-access challenges. The photograph is illustrative.`,
    goal: 390000,
    raised: 172800,
    donors: 54,
    image: 'https://images.pexels.com/photos/8248433/pexels-photo-8248433.jpeg?auto=compress&cs=tinysrgb&w=1200',
    beneficiaryType: 'someone_else',
    beneficiaryName: 'Getachew Asmare',
    city: 'Debre Tabor',
    community: 'South Gondar',
    verified: true,
    daysAgo: 12,
  },
  {
    organizer: 'hana@example.com',
    category: 'emergency',
    title: 'Rebuild three homes after Dire Dawa flooding',
    slug: 'rebuild-homes-after-dire-dawa-flooding',
    summary: 'Emergency shelter, mattresses, school supplies, and repairs for three displaced families.',
    story: `Flash flooding damaged three neighboring homes and destroyed bedding, food stores, school materials, and household tools. The families are temporarily staying with relatives while the structures dry out.\n\nThe first ETB 180,000 will provide urgent shelter materials and household basics. The remaining funds will purchase cement, corrugated roofing, doors, and skilled labor for safe repairs.\n\nThis fictional demo reflects recurring flood emergencies in the region. The African flood photograph is illustrative.`,
    goal: 950000,
    raised: 641700,
    donors: 211,
    image: 'https://images.pexels.com/photos/36829317/pexels-photo-36829317.jpeg?auto=compress&cs=tinysrgb&w=1200',
    beneficiaryType: 'someone_else',
    beneficiaryName: 'Three Dire Dawa families',
    city: 'Dire Dawa',
    community: 'Dechatu',
    verified: true,
    daysAgo: 9,
  },
  {
    organizer: 'mekdes@example.com',
    category: 'business',
    title: 'Help Almaz reopen her vegetable stall',
    slug: 'help-almaz-reopen-her-vegetable-stall',
    summary: 'Replace a fire-damaged market stall, weighing scale, crates, and starting inventory.',
    story: `Almaz has supported her household for eight years by selling vegetables in an Addis Ababa neighborhood market. An overnight electrical fire destroyed her stall, scale, storage crates, and most of her working capital.\n\nThe budget covers a simple rebuilt kiosk, a commercial scale, reusable crates, the first two weeks of produce, and the market permit. Reopening will restore income for Almaz and two assistants.\n\nThis is a fictional demo inspired by common small-business recovery needs. The Addis Ababa market photograph is illustrative.`,
    goal: 280000,
    raised: 196450,
    donors: 73,
    image: 'https://images.pexels.com/photos/41153424/pexels-photo-41153424.jpeg?auto=compress&cs=tinysrgb&w=1200',
    beneficiaryType: 'self',
    beneficiaryName: 'Almaz Alemu',
    city: 'Addis Ababa',
    community: 'Kolfe Keranio',
    verified: true,
    daysAgo: 21,
  },
  {
    organizer: 'samuel@example.com',
    category: 'business',
    title: 'Solar irrigation pump for a North Wollo farm',
    slug: 'solar-irrigation-pump-north-wollo-farm',
    summary: 'A shared solar pump and water tank for six smallholder farming households.',
    story: `Six smallholder households currently rely on irregular rain and a rented diesel pump to grow onions, tomatoes, and leafy vegetables. Fuel costs consume much of each harvest’s income.\n\nA locally supplied solar pump, hoses, and a 5,000-litre storage tank will allow the group to irrigate reliably and grow during the dry season. Members have agreed on a maintenance fund and shared schedule.\n\nThis fictional demo reflects real agricultural financing needs. The Ethiopian farmer pictured is illustrative.`,
    goal: 520000,
    raised: 287000,
    donors: 91,
    image: 'https://images.pexels.com/photos/12344986/pexels-photo-12344986.jpeg?auto=compress&cs=tinysrgb&w=1200',
    beneficiaryType: 'charity',
    beneficiaryName: 'Gidan Smallholder Group',
    city: 'Woldiya',
    community: 'North Wollo',
    verified: false,
    daysAgo: 34,
  },
  {
    organizer: 'abel@example.com',
    category: 'family',
    title: 'A wheelchair and safe home ramp for Ato Kebede',
    slug: 'wheelchair-and-home-ramp-for-ato-kebede',
    summary: 'A durable wheelchair, pressure cushion, accessible ramp, and follow-up physiotherapy.',
    story: `After a stroke, 67-year-old Ato Kebede has limited mobility and currently depends on relatives to move between his bed and the courtyard. The family’s doorway and front steps are not accessible.\n\nFunds will purchase a fitted wheelchair and pressure-relief cushion, build a handrailed ramp, widen one doorway, and cover six physiotherapy visits.\n\nThis is a fictional demo based on common accessibility needs. The African wheelchair user pictured is illustrative.`,
    goal: 185000,
    raised: 122600,
    donors: 47,
    image: 'https://images.pexels.com/photos/11588163/pexels-photo-11588163.jpeg?auto=compress&cs=tinysrgb&w=1200',
    beneficiaryType: 'someone_else',
    beneficiaryName: 'Kebede Wolde',
    city: 'Gondar',
    community: 'Azezo',
    verified: true,
    daysAgo: 16,
  },
  {
    organizer: 'rahel@example.com',
    category: 'community',
    title: 'Solar backup power for a maternal health clinic',
    slug: 'solar-backup-for-maternal-health-clinic',
    summary: 'Reliable lighting and refrigeration for a rural clinic serving mothers and newborns.',
    story: `A rural health post outside Hawassa serves mothers from seven surrounding kebeles, but frequent power interruptions affect night deliveries, vaccine refrigeration, and basic laboratory work.\n\nThe project includes solar panels, batteries, an inverter, installation, and training for two local technicians. The clinic committee has committed funds for routine maintenance.\n\nThis is a fictional demo reflecting real rural health infrastructure needs. The African mother and child pictured are illustrative.`,
    goal: 1800000,
    raised: 1124000,
    donors: 304,
    image: 'https://images.pexels.com/photos/39539369/pexels-photo-39539369.jpeg?auto=compress&cs=tinysrgb&w=1200',
    beneficiaryType: 'charity',
    beneficiaryName: 'Wondo Health Post Committee',
    city: 'Hawassa',
    community: 'Wondo Genet',
    verified: true,
    daysAgo: 42,
  },
  {
    organizer: 'rahel@example.com',
    category: 'education',
    title: 'Teacher training and books for a village school',
    slug: 'teacher-training-and-books-village-school',
    summary: 'Reading books, teaching guides, and practical training for six primary-school teachers.',
    story: `A village primary school near Bahir Dar has growing enrollment but very few age-appropriate reading books. Six teachers have also requested practical training in early-grade literacy and inclusive classrooms.\n\nThe fundraiser will buy 420 locally published books, classroom storage, and a three-day workshop led by experienced educators. Purchases and attendance records will be shared in updates.\n\nThis is a fictional demo based on common school resource gaps. The African classroom photograph is illustrative.`,
    goal: 340000,
    raised: 218000,
    donors: 66,
    image: 'https://images.pexels.com/photos/15772957/pexels-photo-15772957.jpeg?auto=compress&cs=tinysrgb&w=1200',
    beneficiaryType: 'charity',
    beneficiaryName: 'Tis Abay Primary School Committee',
    city: 'Bahir Dar',
    community: 'Tis Abay',
    verified: true,
    daysAgo: 25,
  },
  {
    organizer: 'hana@example.com',
    category: 'community',
    title: 'Clean water point for families near Harar',
    slug: 'clean-water-point-for-families-near-harar',
    summary: 'Repair a borehole, add a storage tank, and install two public taps close to the village.',
    story: `Families in this community walk long distances to collect water after the nearest borehole pump stopped working. Women and children often make the journey before school and again in the evening.\n\nA local technician has assessed the borehole. The budget covers a replacement pump, a raised tank, two tap stands, fencing, and water-quality testing. A community committee will collect a small maintenance contribution.\n\nThis is a fictional demo reflecting real water-access projects. The Ethiopian woman pictured is illustrative.`,
    goal: 760000,
    raised: 439000,
    donors: 158,
    image: 'https://images.pexels.com/photos/11576845/pexels-photo-11576845.jpeg?auto=compress&cs=tinysrgb&w=1200',
    beneficiaryType: 'charity',
    beneficiaryName: 'Harar Water Committee',
    city: 'Harar',
    community: 'Sofi',
    verified: true,
    daysAgo: 31,
  },
];

const DEMO_FUNDRAISER_SLUGS = DEMO_CAMPAIGNS.map((campaign) => campaign.slug);

const LEGACY_PLACEHOLDER_CAMPAIGN_SLUGS = [
  'help-test-campaign-xx-mv81jqvo',
  'gdfgf-mv8321gt',
  'ounts-and-permissions-mvgnve8j',
  'you-can-restore-it-later-mvgq819x',
  'smoke-test-lock-fundraiser-mvi461ae',
  'smoke-test-edit-fundraiser-mvi46z3a',
  'smoke-test-unverify-fundraiser-mvi4gnq9',
  'smoke-test-documents-fundraiser-mvi4reia',
  'added-or-completed-5-what-tests-were-executed-and-their-r-mwer9tlb',
];

/**
 * Demo accounts and fundraisers. Account passwords and KYC decisions are insert-only;
 * the two original demo campaigns receive refreshed illustrative content.
 */
async function seedDemoData() {
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);

  const inserted = await db.query(
    `INSERT INTO users (id, email, password_hash, first_name, last_name, phone, locale, role, email_verified, country_code, is_verified)
     VALUES
       ('11111111-1111-1111-1111-111111111111', 'admin@hulufund.com', $1, 'Hulu', 'Admin', '+251911000001', 'en', 'super_admin', TRUE, 'ET', TRUE),
       ('44444444-4444-4444-4444-444444444444', 'manager@hulufund.com', $1, 'Mulu', 'Manager', '+251911000004', 'en', 'manager', TRUE, 'ET', TRUE),
       ('22222222-2222-2222-2222-222222222222', 'sara@example.com', $1, 'Sara', 'Bekele', '+251911000002', 'am', 'member', TRUE, 'ET', TRUE),
       ('33333333-3333-3333-3333-333333333333', 'dawit@example.com', $1, 'Dawit', 'Tadesse', '+251911000003', 'om', 'member', TRUE, 'ET', FALSE)
     ON CONFLICT DO NOTHING
     RETURNING id, is_verified`,
    [passwordHash]
  );

  for (const row of inserted.rows) {
    await db.query(
      `INSERT INTO kyc_verifications (user_id, status) VALUES ($1, $2)
       ON CONFLICT (user_id) DO NOTHING`,
      [row.id, row.is_verified ? 'approved' : 'not_started']
    );
  }

  for (const user of DEMO_USERS) {
    await db.query(
      `INSERT INTO users (
         id, email, password_hash, first_name, last_name, phone, avatar_url, bio,
         locale, role, email_verified, country_code, is_verified, profile_visibility
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'member', TRUE, 'ET', $10, 'public')
       ON CONFLICT DO NOTHING`,
      [
        user.id,
        user.email,
        passwordHash,
        user.firstName,
        user.lastName,
        user.phone,
        user.avatar,
        user.bio,
        user.locale,
        user.verified,
      ]
    );
    await db.query(
      `UPDATE users
       SET avatar_url = COALESCE(avatar_url, $2),
           bio = COALESCE(NULLIF(bio, ''), $3),
           profile_visibility = 'public'
       WHERE email = $1`,
      [user.email, user.avatar, user.bio]
    );
    const seededUser = await db.query(`SELECT id, is_verified FROM users WHERE email = $1`, [
      user.email,
    ]);
    if (seededUser.rows[0]) {
      await db.query(
        `INSERT INTO kyc_verifications (user_id, status) VALUES ($1, $2)
         ON CONFLICT (user_id) DO NOTHING`,
        [
          seededUser.rows[0].id,
          seededUser.rows[0].is_verified ? 'approved' : 'not_started',
        ]
      );
    }
  }

  // Promote legacy demo admin role if the row already existed as 'admin'
  await db.query(
    `UPDATE users SET role = 'super_admin'
     WHERE email = 'admin@hulufund.com' AND role = 'admin'`
  );

  await cleanupLegacyPlaceholderData();

  for (const campaign of DEMO_CAMPAIGNS) {
    await db.query(
      `INSERT INTO campaigns (
         organizer_id, category_id, title, slug, story, summary, goal_amount, currency,
         amount_raised, donor_count, cover_image_url, status, beneficiary_type,
         beneficiary_name, location_city, location_community, location_country,
         is_verified, published_at, created_at
       )
       SELECT
         u.id, c.id, $3, $4, $5, $6, $7, 'ETB', $8, $9, $10,
         'active', $11, $12, $13, $14, 'ET', $15,
         NOW() - ($16 * INTERVAL '1 day'), NOW() - ($16 * INTERVAL '1 day')
       FROM users u
       JOIN categories c ON c.slug = $2
       WHERE u.email = $1
       ON CONFLICT (slug) DO NOTHING`,
      [
        campaign.organizer,
        campaign.category,
        campaign.title,
        campaign.slug,
        campaign.story,
        campaign.summary,
        campaign.goal,
        campaign.raised,
        campaign.donors,
        campaign.image,
        campaign.beneficiaryType,
        campaign.beneficiaryName,
        campaign.city,
        campaign.community,
        campaign.verified,
        campaign.daysAgo,
      ]
    );
  }

  await refreshLegacyDemoCampaigns();
  await ensureDemoActivity();
  await ensureDemoMedia();
  await ensureDemoReceivingAccounts();
}

/** Remove old smoke-test rows and replace placeholder profile names from early development. */
async function cleanupLegacyPlaceholderData() {
  const profileFixes = [
    {
      email: 'admin@example.com',
      firstName: 'Shimelis',
      lastName: 'Kebede',
      bio: 'Community organizer in Addis Ababa focused on education and neighborhood support.',
      avatar: 'https://images.pexels.com/photos/17815937/pexels-photo-17815937.jpeg?auto=compress&cs=tinysrgb&w=400',
    },
    {
      email: 'admifn@example.com',
      firstName: 'Feven',
      lastName: 'Fikru',
      bio: 'Small-business owner and community volunteer based in Addis Ababa.',
      avatar: 'https://images.pexels.com/photos/41153421/pexels-photo-41153421.jpeg?auto=compress&cs=tinysrgb&w=400',
    },
    {
      email: 'admin2@example.com',
      firstName: 'Selamawit',
      lastName: 'Desta',
      bio: 'Education advocate supporting students and families in Oromia.',
      avatar: 'https://images.pexels.com/photos/8248293/pexels-photo-8248293.jpeg?auto=compress&cs=tinysrgb&w=400',
    },
    {
      email: 'sara@example.com',
      firstName: 'Sara',
      lastName: 'Bekele',
      bio: 'Parent and community fundraiser in Addis Ababa.',
      avatar: 'https://images.pexels.com/photos/39539369/pexels-photo-39539369.jpeg?auto=compress&cs=tinysrgb&w=400',
    },
    {
      email: 'dawit@example.com',
      firstName: 'Dawit',
      lastName: 'Tadesse',
      bio: 'Regular huluFund supporter interested in education and community projects.',
      avatar: 'https://images.pexels.com/photos/12344986/pexels-photo-12344986.jpeg?auto=compress&cs=tinysrgb&w=400',
    },
  ];

  for (const profile of profileFixes) {
    await db.query(
      `UPDATE users
       SET first_name = $2,
           last_name = $3,
           bio = $4,
           avatar_url = $5,
           profile_visibility = 'public'
       WHERE email = $1`,
      [
        profile.email,
        profile.firstName,
        profile.lastName,
        profile.bio,
        profile.avatar,
      ]
    );
  }

  await db.query(
    `UPDATE users
     SET bio = 'Student in Addis Ababa focused on recovery and returning to school.',
         avatar_url = 'https://images.pexels.com/photos/8248293/pexels-photo-8248293.jpeg?auto=compress&cs=tinysrgb&w=400',
         profile_visibility = 'public'
     WHERE first_name = 'Liya' AND last_name = 'Abebe' AND email IS NULL`
  );

  const placeholderCampaigns = await db.query(
    `SELECT id FROM campaigns WHERE slug = ANY($1)`,
    [LEGACY_PLACEHOLDER_CAMPAIGN_SLUGS]
  );
  const ids = placeholderCampaigns.rows.map((row) => row.id);
  if (!ids.length) return;

  // Donations restrict fundraiser deletion; their related comments are detached automatically.
  await db.query(`DELETE FROM donations WHERE campaign_id = ANY($1)`, [ids]);
  await db.query(`DELETE FROM campaigns WHERE id = ANY($1)`, [ids]);
}

/** Refresh only fields from the two legacy demo rows that shipped before the richer sample set. */
async function refreshLegacyDemoCampaigns() {
  for (const campaign of DEMO_CAMPAIGNS.slice(0, 2)) {
    await db.query(
      `UPDATE campaigns
       SET title = $2,
           story = $3,
           summary = $4,
           goal_amount = $5,
           amount_raised = $6,
           donor_count = $7,
           cover_image_url = $8,
           beneficiary_name = $9,
           location_city = $10,
           location_community = $11,
           is_verified = $12
       WHERE slug = $1`,
      [
        campaign.slug,
        campaign.title,
        campaign.story,
        campaign.summary,
        campaign.goal,
        campaign.raised,
        campaign.donors,
        campaign.image,
        campaign.beneficiaryName,
        campaign.city,
        campaign.community,
        campaign.verified,
      ]
    );
  }
}

/** Add representative activity so fundraiser detail pages look lived-in without inflating totals. */
async function ensureDemoActivity() {
  const donor = await db.query(`SELECT id FROM users WHERE email = 'dawit@example.com'`);

  for (const campaignData of DEMO_CAMPAIGNS) {
    const campaign = await db.query(
      `SELECT id, organizer_id, currency FROM campaigns WHERE slug = $1`,
      [campaignData.slug]
    );
    if (!campaign.rows[0]) continue;
    const campaignRow = campaign.rows[0];

    const donationCount = await db.query(
      `SELECT COUNT(*)::int AS n FROM donations
       WHERE campaign_id = $1 AND payment_intent_id LIKE 'demo-seed-%'`,
      [campaignRow.id]
    );
    if (donationCount.rows[0].n === 0) {
      const sampleDonations = [
        {
          amount: Math.max(500, Math.round(campaignData.goal * 0.012 / 100) * 100),
          name: 'Meron T.',
          message: 'Wishing you strength and a successful outcome.',
          anonymous: false,
          provider: 'telebirr',
        },
        {
          amount: Math.max(1000, Math.round(campaignData.goal * 0.02 / 100) * 100),
          name: null,
          message: 'Our family is standing with you.',
          anonymous: true,
          provider: 'cbe',
        },
        {
          amount: Math.max(250, Math.round(campaignData.goal * 0.006 / 100) * 100),
          name: 'Dawit Tadesse',
          message: 'May many more people join this effort.',
          anonymous: false,
          provider: 'card',
        },
      ];

      for (let i = 0; i < sampleDonations.length; i += 1) {
        const donation = sampleDonations[i];
        await db.query(
          `INSERT INTO donations (
             campaign_id, donor_id, amount, tip_amount, currency, is_anonymous,
             donor_display_name, message, status, payment_intent_id, payment_provider,
             created_at
           )
           VALUES ($1, $2, $3, 0, $4, $5, $6, $7, 'succeeded', $8, $9,
                   NOW() - (($10::int + $11::int) * INTERVAL '1 day'))`,
          [
            campaignRow.id,
            i === 2 ? donor.rows[0]?.id || null : null,
            donation.amount,
            campaignRow.currency,
            donation.anonymous,
            donation.name,
            donation.message,
            `demo-seed-${campaignData.slug}-${i + 1}`,
            donation.provider,
            i * 2 + 1,
            campaignData.daysAgo > 12 ? 0 : 1,
          ]
        );
      }
    }

    const updateCount = await db.query(
      `SELECT COUNT(*)::int AS n FROM campaign_updates WHERE campaign_id = $1`,
      [campaignRow.id]
    );
    if (updateCount.rows[0].n === 0) {
      await db.query(
        `INSERT INTO campaign_updates (
           campaign_id, author_id, title, body, created_at
         )
         VALUES (
           $1, $2, $3, $4,
           NOW() - (GREATEST(2, $5 - 4) * INTERVAL '1 day')
         )`,
        [
          campaignRow.id,
          campaignRow.organizer_id,
          'Thank you for the early support',
          `We have begun confirming costs with the relevant local suppliers and service providers. Thank you to everyone who has donated or shared this fundraiser. We will post the next update when the first payment is made.`,
          campaignData.daysAgo,
        ]
      );
    }

    const commentCount = await db.query(
      `SELECT COUNT(*)::int AS n FROM comments WHERE campaign_id = $1`,
      [campaignRow.id]
    );
    if (commentCount.rows[0].n === 0) {
      await db.query(
        `INSERT INTO comments (campaign_id, user_id, body, created_at)
         VALUES ($1, $2, $3, NOW() - INTERVAL '2 days')`,
        [
          campaignRow.id,
          donor.rows[0]?.id || null,
          'Shared with friends and family. Wishing everyone involved courage and good progress.',
        ]
      );
    }
  }
}

/** Demo fundraisers need receiving rails so donate works out of the box. */
async function ensureDemoReceivingAccounts() {
  const organizers = await db.query(
    `SELECT DISTINCT u.id
     FROM users u
     JOIN campaigns c ON c.organizer_id = u.id
     WHERE c.slug = ANY($1)`,
    [DEMO_FUNDRAISER_SLUGS]
  );

  for (let i = 0; i < organizers.rows.length; i += 1) {
    const userId = organizers.rows[i].id;
    const suffix = String(i + 21).padStart(2, '0');
    const wallet = [
      ['telebirr', `09110000${suffix}`],
      ['cbe', `10001234567${suffix}`],
      ['awash', `01345678901${suffix}`],
    ];
    for (const [platform, accountNumber] of wallet) {
      await db.query(
        `INSERT INTO user_receiving_accounts (user_id, platform, account_number)
         VALUES ($1, $2, $3)
         ON CONFLICT (user_id, platform) DO NOTHING`,
        [userId, platform, accountNumber]
      );
    }

    const campaigns = await db.query(
      `SELECT id FROM campaigns
       WHERE organizer_id = $1 AND slug = ANY($2) AND deleted_at IS NULL`,
      [userId, DEMO_FUNDRAISER_SLUGS]
    );
    for (const campaign of campaigns.rows) {
      for (const [platform, accountNumber] of wallet) {
        const userAcc = await db.query(
          `SELECT id FROM user_receiving_accounts WHERE user_id = $1 AND platform = $2`,
          [userId, platform]
        );
        await db.query(
          `INSERT INTO campaign_receiving_accounts
             (campaign_id, platform, account_number, user_receiving_account_id)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (campaign_id, platform) DO NOTHING`,
          [campaign.id, platform, accountNumber, userAcc.rows[0]?.id || null]
        );
      }
    }
  }
}

/** Keep demo galleries consistent with their verified African/Ethiopian cover photography. */
async function ensureDemoMedia() {
  const campaigns = await db.query(
    `SELECT id, slug, cover_image_url FROM campaigns WHERE slug = ANY($1)`,
    [DEMO_FUNDRAISER_SLUGS]
  );
  for (const campaign of campaigns.rows) {
    // Remove the unrelated YouTube placeholders from the original two-row demo seed.
    await db.query(
      `DELETE FROM campaign_media
       WHERE campaign_id = $1 AND media_type = 'youtube'`,
      [campaign.id]
    );
    // Older demo galleries used generic Unsplash images with uncertain subjects.
    await db.query(
      `UPDATE campaign_media
       SET media_url = $2
       WHERE campaign_id = $1
         AND media_type = 'image'
         AND media_url LIKE 'https://images.unsplash.com/%'`,
      [campaign.id, campaign.cover_image_url]
    );

    const existing = await db.query(
      `SELECT COUNT(*)::int AS n FROM campaign_media WHERE campaign_id = $1`,
      [campaign.id]
    );
    if (existing.rows[0].n > 0) continue;

    if (campaign.cover_image_url) {
      await db.query(
        `INSERT INTO campaign_media (campaign_id, media_url, media_type, caption, sort_order)
         VALUES ($1, $2, 'image', $3, 0)`,
        [
          campaign.id,
          campaign.cover_image_url,
          'Illustrative African or Ethiopian stock photograph',
        ]
      );
    }
  }
}

async function ensureDemoData() {
  await runMigrationsLocked();
  if (shouldSeedDemoData()) await seedDemoData();
}

module.exports = {
  waitForDb,
  runMigrations: runMigrationsLocked,
  seedDemoData,
  ensureDemoData,
  DEMO_PASSWORD,
};
