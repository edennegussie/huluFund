-- huluFund schema (GoFundMe-style)
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "citext";

-- Fresh-install baseline. backend/src/bootstrap.js applies the same shape idempotently
-- to existing databases on every API start — keep the two in sync.

-- Account roles: `member` = public user. Campaign participation (donate vs organize)
-- is per-fundraiser, not an exclusive account type. Legacy `donor`/`organizer`/`admin`
-- are kept only so old rows can be migrated (to `member` / `super_admin`).
CREATE TYPE user_role AS ENUM ('member', 'donor', 'organizer', 'admin', 'manager', 'super_admin');
CREATE TYPE kyc_status AS ENUM ('not_started', 'pending', 'approved', 'rejected', 'resubmit');
CREATE TYPE id_document_type AS ENUM ('passport', 'national_id', 'drivers_license', 'residence_permit');
CREATE TYPE campaign_status AS ENUM (
  'draft',
  'active',
  'paused',
  'hidden',
  'completed',
  'closed',
  'under_review',
  'removed'
);
CREATE TYPE beneficiary_type AS ENUM ('self', 'someone_else', 'charity');
CREATE TYPE donation_status AS ENUM ('pending', 'processing', 'succeeded', 'failed', 'refunded');

-- Email or phone identifies an account; password is NULL for OTP-only accounts.
CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email CITEXT UNIQUE,
  password_hash TEXT,
  first_name VARCHAR(100) NOT NULL,
  last_name VARCHAR(100) NOT NULL,
  phone VARCHAR(30),
  avatar_url TEXT,
  bio TEXT,
  profile_visibility VARCHAR(20) NOT NULL DEFAULT 'private'
    CONSTRAINT users_profile_visibility_check CHECK (profile_visibility IN ('private', 'public')),
  country_code CHAR(2) DEFAULT 'ET',
  locale VARCHAR(10) NOT NULL DEFAULT 'en'
    CONSTRAINT users_locale_check CHECK (locale IN ('en', 'am', 'om')),
  role user_role NOT NULL DEFAULT 'member',
  email_verified BOOLEAN NOT NULL DEFAULT FALSE,
  phone_verified BOOLEAN NOT NULL DEFAULT FALSE,
  is_verified BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  deactivated_at TIMESTAMPTZ,
  deactivated_by UUID REFERENCES users(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX users_phone_unique ON users (phone) WHERE phone IS NOT NULL AND phone <> '';
CREATE INDEX idx_users_deactivated ON users (deactivated_at DESC NULLS LAST) WHERE is_active = FALSE;

CREATE TABLE auth_otps (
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
);

CREATE INDEX idx_auth_otps_lookup ON auth_otps (destination, purpose, channel, created_at DESC);

-- Rotating refresh tokens (stored as SHA-256 hashes); access JWTs are short-lived.
CREATE TABLE refresh_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash CHAR(64) NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  replaced_by UUID REFERENCES refresh_tokens(id) ON DELETE SET NULL,
  user_agent VARCHAR(255),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_refresh_tokens_user ON refresh_tokens (user_id) WHERE revoked_at IS NULL;

CREATE TABLE kyc_verifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  status kyc_status NOT NULL DEFAULT 'not_started',
  legal_first_name VARCHAR(100),
  legal_last_name VARCHAR(100),
  date_of_birth DATE,
  nationality CHAR(2),
  address_line1 TEXT,
  address_line2 TEXT,
  city VARCHAR(100),
  region VARCHAR(100),
  postal_code VARCHAR(30),
  country_code CHAR(2) DEFAULT 'ET',
  id_document_type id_document_type,
  id_document_number VARCHAR(100),
  id_document_front_url TEXT,
  id_document_back_url TEXT,
  selfie_url TEXT,
  rejection_reason TEXT,
  submitted_at TIMESTAMPTZ,
  reviewed_at TIMESTAMPTZ,
  reviewed_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE categories (
  id SERIAL PRIMARY KEY,
  slug VARCHAR(50) UNIQUE NOT NULL,
  name_en VARCHAR(100) NOT NULL,
  name_am VARCHAR(100) NOT NULL,
  name_om VARCHAR(100) NOT NULL,
  description_en TEXT,
  icon VARCHAR(50),
  sort_order INT NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organizer_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  category_id INT REFERENCES categories(id),
  category_other VARCHAR(150),
  title VARCHAR(150) NOT NULL,
  slug VARCHAR(180) UNIQUE NOT NULL,
  story TEXT NOT NULL,
  summary VARCHAR(280),
  goal_amount NUMERIC(14, 2) NOT NULL CHECK (goal_amount > 0),
  currency CHAR(3) NOT NULL DEFAULT 'ETB',
  amount_raised NUMERIC(14, 2) NOT NULL DEFAULT 0,
  donor_count INT NOT NULL DEFAULT 0,
  CONSTRAINT campaigns_totals_check CHECK (amount_raised >= 0 AND donor_count >= 0),
  cover_image_url TEXT,
  status campaign_status NOT NULL DEFAULT 'draft',
  is_verified BOOLEAN NOT NULL DEFAULT FALSE,
  -- Closed by staff: the organizer cannot change the status.
  closed_by_staff BOOLEAN NOT NULL DEFAULT FALSE,
  beneficiary_type beneficiary_type NOT NULL DEFAULT 'self',
  beneficiary_name VARCHAR(150),
  location_city VARCHAR(100),
  location_community VARCHAR(150),
  location_country CHAR(2) DEFAULT 'ET',
  allow_comments BOOLEAN NOT NULL DEFAULT TRUE,
  end_date DATE,
  published_at TIMESTAMPTZ,
  deleted_at TIMESTAMPTZ,
  deleted_by UUID REFERENCES users(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_campaigns_status ON campaigns(status);
CREATE INDEX idx_campaigns_deleted ON campaigns(deleted_at) WHERE deleted_at IS NOT NULL;
CREATE INDEX idx_campaigns_organizer ON campaigns(organizer_id);
CREATE INDEX idx_campaigns_category ON campaigns(category_id);
CREATE INDEX idx_campaigns_raised ON campaigns(amount_raised DESC);

CREATE TABLE campaign_verification_docs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id UUID NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  file_url TEXT NOT NULL,
  file_name VARCHAR(255),
  mime_type VARCHAR(100),
  file_size INTEGER,
  -- Private (organizer + huluFund staff) unless the organizer shows it on the fundraiser page.
  is_public BOOLEAN NOT NULL DEFAULT FALSE,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_campaign_verification_docs_campaign ON campaign_verification_docs(campaign_id);

CREATE TABLE campaign_media (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id UUID NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  media_url TEXT NOT NULL,
  media_type VARCHAR(20) NOT NULL DEFAULT 'image'
    CONSTRAINT campaign_media_type_check CHECK (media_type IN ('image', 'youtube')),
  caption TEXT,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE donations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id UUID NOT NULL REFERENCES campaigns(id) ON DELETE RESTRICT,
  donor_id UUID REFERENCES users(id) ON DELETE SET NULL,
  amount NUMERIC(14, 2) NOT NULL CHECK (amount > 0),
  tip_amount NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (tip_amount >= 0),
  currency CHAR(3) NOT NULL DEFAULT 'ETB',
  is_anonymous BOOLEAN NOT NULL DEFAULT FALSE,
  donor_display_name VARCHAR(120),
  donor_email CITEXT,
  message TEXT,
  status donation_status NOT NULL DEFAULT 'pending',
  payment_intent_id VARCHAR(120),
  -- Payment method id from payment-service (card, telebirr, mpesa, cbe, boa, awash, chapa)
  payment_provider VARCHAR(50) DEFAULT 'card',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_donations_campaign ON donations(campaign_id);
CREATE INDEX idx_donations_donor ON donations(donor_id);
CREATE INDEX idx_donations_status ON donations(status);

CREATE TABLE campaign_updates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id UUID NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  author_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  title VARCHAR(200) NOT NULL,
  body TEXT NOT NULL,
  media_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id UUID NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  donation_id UUID REFERENCES donations(id) ON DELETE SET NULL,
  parent_id UUID REFERENCES comments(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  is_hidden BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_comments_campaign ON comments (campaign_id, created_at DESC);
CREATE INDEX idx_comments_parent ON comments (parent_id, created_at ASC);

CREATE TABLE comment_likes (
  comment_id UUID NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (comment_id, user_id)
);

CREATE INDEX idx_comment_likes_user ON comment_likes (user_id, created_at DESC);

-- Receiving destinations for direct deposits (huluFund does not hold funds / no withdrawals).
-- User wallet: one account number per platform. Campaign snapshot: which rails accept donations.
CREATE TABLE user_receiving_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  platform VARCHAR(50) NOT NULL
    CONSTRAINT user_receiving_accounts_platform_check
      CHECK (platform IN ('telebirr', 'mpesa', 'cbe', 'boa', 'awash', 'chapa')),
  account_number VARCHAR(100) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT user_receiving_accounts_user_platform UNIQUE (user_id, platform)
);

CREATE INDEX idx_user_receiving_accounts_user ON user_receiving_accounts (user_id);

CREATE TABLE campaign_receiving_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id UUID NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  platform VARCHAR(50) NOT NULL
    CONSTRAINT campaign_receiving_accounts_platform_check
      CHECK (platform IN ('telebirr', 'mpesa', 'cbe', 'boa', 'awash', 'chapa')),
  account_number VARCHAR(100) NOT NULL,
  user_receiving_account_id UUID REFERENCES user_receiving_accounts(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT campaign_receiving_accounts_campaign_platform UNIQUE (campaign_id, platform)
);

CREATE INDEX idx_campaign_receiving_accounts_campaign
  ON campaign_receiving_accounts (campaign_id);

CREATE TABLE shares (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id UUID NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  channel VARCHAR(40) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE contact_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  name VARCHAR(120) NOT NULL,
  phone VARCHAR(40) NOT NULL,
  message TEXT NOT NULL,
  status VARCHAR(30) NOT NULL DEFAULT 'new'
    CONSTRAINT contact_messages_status_check CHECK (status IN ('new', 'read', 'replied', 'archived')),
  -- `user` = contact form; `admin_notice` = huluFund notice to a reporter (see content_reports)
  origin VARCHAR(30) NOT NULL DEFAULT 'user'
    CONSTRAINT contact_messages_origin_check CHECK (origin IN ('user', 'admin_notice')),
  unread_for_user BOOLEAN NOT NULL DEFAULT FALSE,
  user_read_at TIMESTAMPTZ,
  related_report_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_contact_messages_user ON contact_messages (user_id, created_at DESC);
CREATE INDEX idx_contact_messages_unread ON contact_messages (user_id) WHERE unread_for_user = TRUE;
CREATE INDEX idx_contact_messages_origin ON contact_messages (origin, created_at DESC);

CREATE TABLE contact_message_replies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id UUID NOT NULL REFERENCES contact_messages(id) ON DELETE CASCADE,
  author_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  body TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_contact_message_replies_message
  ON contact_message_replies (message_id, created_at ASC);

CREATE TABLE user_conversations (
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
);

CREATE INDEX idx_user_conversations_low
  ON user_conversations (user_low_id, last_message_at DESC NULLS LAST);
CREATE INDEX idx_user_conversations_high
  ON user_conversations (user_high_id, last_message_at DESC NULLS LAST);

CREATE TABLE user_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES user_conversations(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_user_messages_conversation
  ON user_messages (conversation_id, created_at ASC);

CREATE TABLE content_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  target_type VARCHAR(20) NOT NULL
    CONSTRAINT content_reports_target_type_check CHECK (target_type IN ('fundraiser', 'comment')),
  campaign_id UUID REFERENCES campaigns(id) ON DELETE CASCADE,
  comment_id UUID REFERENCES comments(id) ON DELETE CASCADE,
  reporter_id UUID REFERENCES users(id) ON DELETE SET NULL,
  reason VARCHAR(40) NOT NULL,
  details TEXT,
  status VARCHAR(30) NOT NULL DEFAULT 'pending'
    CONSTRAINT content_reports_status_check
    CHECK (status IN ('pending', 'under_review', 'resolved', 'dismissed')),
  resolution_notes TEXT,
  reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT content_reports_target_ref_check CHECK (
    (target_type = 'fundraiser' AND campaign_id IS NOT NULL AND comment_id IS NULL)
    OR (target_type = 'comment' AND comment_id IS NOT NULL)
  )
);

ALTER TABLE contact_messages
  ADD CONSTRAINT contact_messages_related_report_id_fkey
  FOREIGN KEY (related_report_id) REFERENCES content_reports(id) ON DELETE SET NULL;

CREATE INDEX idx_content_reports_campaign ON content_reports (campaign_id, created_at DESC);
CREATE INDEX idx_content_reports_comment ON content_reports (comment_id, created_at DESC);
CREATE INDEX idx_content_reports_status ON content_reports (status, created_at DESC);
CREATE UNIQUE INDEX content_reports_unique_user_campaign
  ON content_reports (reporter_id, campaign_id)
  WHERE reporter_id IS NOT NULL AND target_type = 'fundraiser';
CREATE UNIQUE INDEX content_reports_unique_user_comment
  ON content_reports (reporter_id, comment_id)
  WHERE reporter_id IS NOT NULL AND target_type = 'comment';

CREATE TABLE api_request_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id VARCHAR(64) NOT NULL,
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
);

CREATE INDEX idx_api_request_logs_created ON api_request_logs (created_at DESC);
CREATE INDEX idx_api_request_logs_requester ON api_request_logs (requester_id, created_at DESC);
CREATE INDEX idx_api_request_logs_path ON api_request_logs (route_path, created_at DESC);
CREATE INDEX idx_api_request_logs_status ON api_request_logs (status_code, created_at DESC);
CREATE INDEX idx_api_request_logs_request_id ON api_request_logs (request_id);

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_users_updated BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE PROCEDURE set_updated_at();
CREATE TRIGGER trg_kyc_verifications_updated BEFORE UPDATE ON kyc_verifications
  FOR EACH ROW EXECUTE PROCEDURE set_updated_at();
CREATE TRIGGER trg_categories_updated BEFORE UPDATE ON categories
  FOR EACH ROW EXECUTE PROCEDURE set_updated_at();
CREATE TRIGGER trg_campaigns_updated BEFORE UPDATE ON campaigns
  FOR EACH ROW EXECUTE PROCEDURE set_updated_at();
CREATE TRIGGER trg_campaign_verification_docs_updated BEFORE UPDATE ON campaign_verification_docs
  FOR EACH ROW EXECUTE PROCEDURE set_updated_at();
CREATE TRIGGER trg_campaign_media_updated BEFORE UPDATE ON campaign_media
  FOR EACH ROW EXECUTE PROCEDURE set_updated_at();
CREATE TRIGGER trg_donations_updated BEFORE UPDATE ON donations
  FOR EACH ROW EXECUTE PROCEDURE set_updated_at();
CREATE TRIGGER trg_campaign_updates_updated BEFORE UPDATE ON campaign_updates
  FOR EACH ROW EXECUTE PROCEDURE set_updated_at();
CREATE TRIGGER trg_comments_updated BEFORE UPDATE ON comments
  FOR EACH ROW EXECUTE PROCEDURE set_updated_at();
CREATE TRIGGER trg_comment_likes_updated BEFORE UPDATE ON comment_likes
  FOR EACH ROW EXECUTE PROCEDURE set_updated_at();
CREATE TRIGGER trg_refresh_tokens_updated BEFORE UPDATE ON refresh_tokens
  FOR EACH ROW EXECUTE PROCEDURE set_updated_at();
CREATE TRIGGER trg_auth_otps_updated BEFORE UPDATE ON auth_otps
  FOR EACH ROW EXECUTE PROCEDURE set_updated_at();
CREATE TRIGGER trg_user_conversations_updated BEFORE UPDATE ON user_conversations
  FOR EACH ROW EXECUTE PROCEDURE set_updated_at();
CREATE TRIGGER trg_shares_updated BEFORE UPDATE ON shares
  FOR EACH ROW EXECUTE PROCEDURE set_updated_at();
CREATE TRIGGER trg_contact_messages_updated BEFORE UPDATE ON contact_messages
  FOR EACH ROW EXECUTE PROCEDURE set_updated_at();
CREATE TRIGGER trg_contact_message_replies_updated BEFORE UPDATE ON contact_message_replies
  FOR EACH ROW EXECUTE PROCEDURE set_updated_at();
CREATE TRIGGER trg_content_reports_updated BEFORE UPDATE ON content_reports
  FOR EACH ROW EXECUTE PROCEDURE set_updated_at();
CREATE TRIGGER trg_api_request_logs_updated BEFORE UPDATE ON api_request_logs
  FOR EACH ROW EXECUTE PROCEDURE set_updated_at();
CREATE TRIGGER trg_user_receiving_accounts_updated BEFORE UPDATE ON user_receiving_accounts
  FOR EACH ROW EXECUTE PROCEDURE set_updated_at();
CREATE TRIGGER trg_campaign_receiving_accounts_updated BEFORE UPDATE ON campaign_receiving_accounts
  FOR EACH ROW EXECUTE PROCEDURE set_updated_at();

-- Human-readable references (e.g. FR-100023, DON-100004) are added by the API on start
-- (backend/src/bootstrap.js ensureReferenceCodes): a `ref` column + sequence per table for
-- users, campaigns, donations, content_reports, contact_messages, kyc_verifications,
-- comments, campaign_updates and user_conversations.
