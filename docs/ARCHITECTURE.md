# huluFund Architecture

GoFundMe-style crowdfunding platform for web (React) with a Node API, Postgres, and a separate payment service. Mobile app will live under `/mobile`.

## Services

| Service | Path | Port | Role |
|---------|------|------|------|
| `web` | `/web` | 5173 | Public React SPA (EN / AM / OM) |
| `admin-web` | `/admin-web` | 5174 | Staff console (super admin / manager) |
| `api` | `/backend` | 4000 | Auth, fundraisers, donations, identity verification, `/api/admin` |
| `payment-service` | `/payment-service` | 4001 | Card/bank sandbox; Ethiopian providers later |
| `db` | `/db` | 5432 | PostgreSQL 16 |
| `mobile` | `/mobile` | — | Placeholder for future app |

## Account roles

| Role | Portal | Scope |
|------|--------|--------|
| `member` | web | Public account |
| `super_admin` | admin-web | Manage staff + all moderation/ops endpoints |
| `manager` | admin-web | Moderate fundraisers/comments/reports, users, identity verification, contact |

Members can self-deactivate from Settings (`users.is_active = false`), which blocks sign-in; staff can reactivate in admin-web.

Product language: **fundraisers** (`/api/fundraisers`, web `/fundraisers/:slug`). PostgreSQL table/column names remain `campaigns`, `campaign_id`, etc. `/api/campaigns` is still mounted for backward compatibility.

Admin API prefix: `/api/admin/*` (separate sign-in from public `/api/auth`). Comments with `comments.is_hidden` are excluded from public discovery.

## Reference IDs

Besides the UUID primary key, user-facing records carry a short, unique, human-readable `ref` (like an order number) for support and debugging. Each table has its own sequence starting at 100001; existing rows were numbered in creation order.

| Prefix | Table | Prefix | Table |
|--------|-------|--------|-------|
| `FR-` | `campaigns` (fundraisers) | `MSG-` | `contact_messages` |
| `USR-` | `users` | `KYC-` | `kyc_verifications` |
| `DON-` | `donations` | `CMT-` | `comments` |
| `RPT-` | `content_reports` | `UPD-` | `campaign_updates` |
| `CNV-` | `user_conversations` | | |

Users see their references in the web app (fundraiser page, Manage, My fundraisers, My donations, Settings, contact and report confirmations). Staff can paste any reference into the admin console's top-bar search (`GET /api/admin/lookup?ref=`) to open the record, and the admin fundraiser, user and comment searches match references too. Every API response also carries an `X-Request-Id` header that matches `api_request_logs.request_id`.

## Short share links

Every fundraiser gets a random 9-character hex `campaigns.short_code` (e.g. `0eaec20c8`). Fundraiser API responses include `shortUrl` (`SHORT_LINK_BASE/<code>`, defaulting to `WEB_APP_URL/<code>`), which the Share dialog copies, posts and encodes in the QR code. The `short_links` table is the link directory: `code` → `target_path` (a web-app path such as `/fundraisers/<slug>`, kept relative so links survive domain changes), an optional `campaign_id`, and `click_count` / `last_clicked_at`. A trigger on `campaigns` inserts the row for every new fundraiser, and boot backfills any fundraiser without one. The web app routes `/:code` to `GET /api/short-links/:code` (returns `{ path }`; 404 for unknown codes or fundraisers that are not publicly visible) and opens that path, or the home page. The API also serves `GET /:code` at its root with a 302 redirect to `WEB_APP_URL<path>`, so links issued on the API domain keep working. Both count a click. For a dedicated short domain (e.g. `https://hulufund.me`), point it at the web app or the API and set `SHORT_LINK_BASE` to it.

## Fundraiser statuses

Order numbers are used for organizer status dropdowns and list grouping.

| # | Status | Condition |
|---|--------|-----------|
| 1 | `draft` | Created but not launched, submitted, or published. |
| 2 | `active` | Published and accepting donations. |
| 3 | `paused` | Donation receiving temporarily paused (still viewable publicly via link). |
| 4 | `hidden` | Organizer is enhancing the post before receiving donations. Visible only to the organizer (staff via admin-web). |
| 5 | `completed` | Reached its goal, or the organizer marked it complete. |
| 6 | `closed` | No longer accepting donations (organizer choice or platform policy). When staff close it, `campaigns.closed_by_staff` locks the status so the organizer cannot reopen it. |
| 7 | `under_review` | Admin compliance / reported-concern review. Set automatically when **15** distinct users report the fundraiser (or by staff). Verification documents never change the status. |
| 8 | `removed` | Taken down by admin for policy violations or other valid reasons. Visible only to the organizer on the public site; staff see it in admin-web. |

Soft delete: organizers (or staff) can delete a fundraiser via `DELETE /api/fundraisers/:id`, which sets `campaigns.deleted_at` without removing the row. Soft-deleted fundraisers are hidden from the public app for everyone — including the organizer — and are only visible/restorable in admin-web.

Audit actors on fundraisers: `campaigns.updated_by` (who last modified) and `campaigns.deleted_by` (who soft-deleted). Set on organizer/staff update and delete; staff restore clears `deleted_by`.

Auto-transitions: reaching the goal marks a fundraiser `completed`; **15** distinct user reports on a fundraiser set status to `under_review`. Only `active` fundraisers accept donations.

Public statuses are `active`, `paused`, `completed`, `closed` (listed publicly; open to comments, likes, shares, reports). `draft`, `hidden`, `under_review`, and `removed` are visible only to their organizer on the public site. Soft-deleted fundraisers are not visible there at all.

## Content report statuses

Used for reported fundraisers and reported comments (`content_reports.status`):

| Status | Condition |
|--------|-----------|
| `pending` | A new report has been submitted and is awaiting review. |
| `under_review` | An admin is investigating the report. |
| `resolved` | The report has been investigated and the necessary action has been completed. |
| `dismissed` | The report was reviewed and found to have no sufficient grounds for action. |

When a fundraiser is removed (from a report or directly by staff), every other open report on it is resolved automatically and each reporter gets a notice.

## Core GoFundMe-like flows

1. **Sign up / Sign in** — email, password, first/last name, optional phone, locale
2. **Start a fundraiser** — category, beneficiary (self / someone else / charity), story, goal, cover, publish
3. **Discover & share** — browse, search, category filter, share tracking
4. **Donate** — amount + optional platform tip, anonymous option, message, card payment
5. **Manage** — organizers edit details, story, photos, documents and status after creation (`/fundraisers/:slug/manage`); on a verified fundraiser, saving any content change (title, summary, story, goal, category, beneficiary, location, photos/videos) asks for confirmation and clears fundraiser verification; status and comment-setting changes do not
6. **Updates & comments** — organizer posts, edits and deletes updates; signed-in users and guests (anonymously) comment
7. **Verification** — trust badges; staff always reviews and marks verified (see below). Not a payout step.
8. **Receive donations** — payment providers deposit funds directly to the organizer/beneficiary; huluFund does not hold a withdrawable balance

## Verification (user and fundraiser)

Both are staff-reviewed trust signals. Users/organizers submit; only staff mark verified.

| Kind | Stored as | Values | Submitter | Staff action | Public effect |
|------|-----------|--------|-----------|--------------|---------------|
| **User** (identity) | `users.is_verified` | `false` not verified · `true` staff marked verified | User submits details + government ID upload (`kyc_verifications`, status tracks the review queue) | Admin reviews and marks verified (or rejects / asks resubmit) | Organizer shows as identity verified (LinkedIn-style badge) |
| **Fundraiser** | `campaigns.is_verified` | `false` not verified · `true` staff marked verified | Organizer may attach supporting documents in the **Documents** step (never blocks publishing); each is **Private — for huluFund admins only** (default) or **Public**, listed on the fundraiser page while the fundraiser is publicly visible (`campaign_verification_docs.is_public`) | Staff **Verify** / **Remove verification** in the review view, or **Request changes** — a message to the organizer's inbox that does not change status | Fundraiser shows as verified |

Neither unlocks withdrawals — huluFund does not hold funds. Staff notices (report outcomes, change requests) are read-only `contact_messages` rows with `origin = 'admin_notice'`.

## Sessions

Sign-in returns a short-lived access JWT (`JWT_EXPIRES_IN`, default 15m) and a rotating refresh token (`REFRESH_TOKEN_DAYS`, default 30) stored hashed in `refresh_tokens`. `POST /api/auth/refresh` swaps a refresh token for a new pair; reusing an already-rotated token revokes all of the user's sessions. Password change, deactivation and sign-out revoke tokens.

## Domain model (relationships)

```
users 1──1 kyc_verifications
users 1──* campaigns (organizer)
users 1──* donations (donor, nullable for guests)
users 1──* user_receiving_accounts (one account number per platform)

categories 1──* campaigns

campaigns 1──* donations
campaigns 1──* campaign_updates
campaigns 1──* comments
campaigns 1──* campaign_media
campaigns 1──* shares
campaigns 1──* campaign_receiving_accounts (enabled rails + snapshot account numbers)

donations 0──* comments (optional link)
```

## Receiving accounts

Organizers store **where donations should be deposited** (not a platform balance / withdrawal).

- **Settings wallet** (`user_receiving_accounts`): one account number per platform (`telebirr`, `mpesa`, `cbe`, `boa`, `awash`, `chapa`)
- **Per fundraiser** (`campaign_receiving_accounts`): enable one or more platforms with account numbers (Amazon-style: pick saved or add new + optional save)
- Public fundraiser payloads expose `receivingPlatforms` only (no account numbers)
- Organizer/settings see masked or full numbers as needed for editing
- Donate: card always available; other methods limited to the fundraiser’s enabled platforms. Donor enters **their** phone/account; API attaches the organizer destination server-side and never returns it to the donor
- Publishing / going `active` requires at least one receiving account

## Payment integration

Current provider: `stripe_like` sandbox inside `payment-service`.

- `POST /v1/payment-intents` — charge donation + tip; non-card intents require `destination: { platform, accountNumber }`
- Test donor phone/account/card ending `0000` declines; others succeed (destination is never used as the decline token)
- `donations.payment_provider` stores the chosen payment method id (e.g. `card`); `payment_intent_id` links to the provider
- `POST /api/donations/webhook` requires header `x-webhook-secret: $PAYMENT_WEBHOOK_SECRET`; finalizing a donation is idempotent (totals are only added once)
- The API authenticates to the payment service with `x-api-key: $PAYMENT_SERVICE_API_KEY` and sends `Idempotency-Key: <donation id>`; calls time out after `PAYMENT_SERVICE_TIMEOUT_MS`
- Declines/invalid payment details return 402/400 to the donor; an unreachable provider returns 503 and the donation is marked `failed`
- The sandbox refuses to start in production unless `ALLOW_SANDBOX_PAYMENTS=true` (staging only)
- Planned adapters: Telebirr, Chapa, CBE Birr (same intent API). Card entry must move to the provider's hosted fields/tokenization before going live, so card numbers never pass through the API

## Startup & operations

- On boot the API applies idempotent schema migrations (`src/bootstrap.js`) under a Postgres advisory lock, so several instances can start together. Migrations never rewrite business data (amounts, currencies).
- Demo data is seeded only when `SEED_DEMO_DATA=true`, or when it is unset outside production.
- `/health` checks the database (503 when unreachable). `SIGTERM` drains HTTP connections and closes the pool.
- A maintenance job (every 6h) deletes request logs older than `API_LOG_RETENTION_DAYS`, OTPs older than a day, and long-dead refresh tokens.
- Auth, OTP, contact, comment, report, donation, message and upload endpoints are rate limited per IP / account (in-memory; one limiter per process).
- Uploaded files are checked by content (JPEG/PNG/GIF/WebP, plus PDF for documents) and served with `Content-Security-Policy: sandbox`.
- Fundraiser images must be `/uploads/...` or `https://` URLs and may not point at private documents.

## Brand colors

| Token | Hex | Use |
|-------|-----|-----|
| Primary | `#abc902` | Main actions, brand “hulu”, accents |
| Secondary | `#9e0c69` | Brand “Fund”, secondary CTAs, emphasis |
| Ink | `#102416` | Body text |

Public web and admin console share this primary/secondary theme via CSS variables.
