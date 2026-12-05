# huluFund — Product & Technical Documentation

**Version:** 1.0  
**Date:** 21 October 2026  
**Source of truth:** Application code (backend routes, database schema, payment service, web & admin-web)

---

# Document 0: Basic Description (Layman)

## What huluFund is

huluFund is a fundraising website for Ethiopia, similar to GoFundMe. Anyone can start a page (a **fundraiser**) that asks the public for money for a cause — medical bills, school fees, funerals, churches or mosques, small businesses, community projects. Other people visit the page, read the story, and donate.

The site works in **English**, **Amharic**, and **Afaan Oromoo**. Amounts are shown in Ethiopian Birr (ETB) by default, with US Dollars (USD) as an option.

**Important:** huluFund never holds the money. Payments go through payment providers (card, Telebirr, M-Pesa, CBE Birr, Bank of Abyssinia, Awash Bank, Chapa) toward the organizer or beneficiary. There are no “withdraw” or “payout” screens.

## What people can do

| Who | What they can do |
|-----|------------------|
| **Visitors (no account)** | Browse and search fundraisers, read stories, see donors, donate (anonymously), leave anonymous comments, share links, contact the huluFund team |
| **Members (signed in)** | Everything above, plus start and manage fundraisers, post updates, like and report content, message other members, see donation history, verify identity for a badge, manage profile and settings |
| **Staff** | Use a separate admin website to review and verify fundraisers and identities, handle abuse reports, take down bad content, reply to messages, manage accounts |
| **Super admins** | Everything managers can do, plus manage the staff team itself |

## How common situations are handled

| Situation | What happens |
|-----------|--------------|
| Fundraiser reaches its goal | Switches to **Completed** automatically. Organizer can reopen it. |
| Payment declined | Donation recorded as failed; donor sees an error; fundraiser total unchanged. |
| Fundraiser looks like a scam | Members report it. After **15** different people report it, it goes **Under review** and cannot be edited. Staff dismiss or take it down; every reporter gets a message. |
| Abusive comment | Members report it; staff can hide (and later unhide) it. |
| Organizer edits a verified fundraiser’s story, goal, or photos | After a warning, the verified badge is removed until staff re-check. |
| Staff close a fundraiser | Organizer can no longer reopen it themselves. |
| Organizer deletes a fundraiser | Disappears from the site; staff can restore it from a recycle bin. |
| Member deactivates their account | Cannot sign in; staff can reactivate. |
| Forgot / never set a password | Sign in with a one-time code to email or phone, then set a password. |
| Stolen login token reused | Reusing an old session token signs that user out everywhere. |

---

# Document 1: Business Requirements Document (BRD)

## 1.1 Business objectives

1. Give Ethiopians a trusted, local-language way to raise money for personal, community, and faith causes.
2. Build donor trust through staff-reviewed **identity verification** (people) and **fundraiser verification**, plus visible reporting and moderation.
3. Support local payment methods (mobile money and banks) alongside cards.
4. Stay out of fund custody — huluFund only moves payment instructions to providers and never keeps a balance.

## 1.2 Scope

### In scope (built)

- Public web app
- Staff admin console
- REST API
- Payment service (currently a sandbox mock)
- PostgreSQL database
- Three languages (en, am, om)
- Currencies ETB and USD

### Out of scope / not built yet

- Mobile app (`/mobile` is a placeholder)
- Real payment provider integrations (mock simulates them)
- Real SMS / email delivery (codes and replies are logged only)
- Payouts and withdrawals
- Fundraiser end dates (`end_date` exists in DB but unused)
- Users editing or deleting their own comments
- Notifications to donors when an organizer posts an update

## 1.3 Stakeholders and user roles

| Role | Stored as | Portal | Description |
|------|-----------|--------|-------------|
| Guest | (no account) | Web | Unauthenticated visitor |
| Member | `users.role = 'member'` (legacy `donor`/`organizer` treated the same) | Web | Any public account. “Organizer” and “donor” describe activity on a fundraiser, not account type. |
| Organizer | Member who owns a fundraiser (`campaigns.organizer_id`) | Web | Owner rights on their own fundraisers |
| Manager | `role = 'manager'` | Admin console | Day-to-day moderation and operations |
| Super admin | `role = 'super_admin'` (legacy `admin` treated the same) | Admin console | Everything a manager can do, plus staff management and catalog take-downs |
| Payment provider | system | — | Charges donations; can call back via webhook |

**Rule:** Staff cannot sign in to the public web app; members cannot sign in to the admin console.

## 1.4 Business processes

1. **Account onboarding** — email/password or one-time code (email/phone); optional identity verification
2. **Fundraiser creation** — six-step wizard (Basics → Goal → Story → Media → Documents → Review); draft or published
3. **Fundraiser management** — edit content, media, documents, status, updates, soft delete
4. **Donation** — amount + payment method → charge → totals update (auto-complete if goal reached)
5. **Engagement** — comments (one reply level), likes, shares, donor lists, DMs between members
6. **Trust & safety**
   - Identity (KYC): member submits → staff approve / reject / resubmit
   - Fundraiser verification: organizer attaches docs → staff verify / remove / request changes
   - Reporting: report fundraiser or comment → auto-escalate at 15 reports → staff resolve; reporters get notices
7. **Support** — contact form → staff inbox → replies in member Messages
8. **Account lifecycle** — self-deactivate; staff deactivate/reactivate; staff account management
9. **Data recovery** — recycle bin for soft-deleted fundraisers

## 1.5 Functionality matrix by role

Legend: ✅ allowed · ❌ not allowed · “own” = only on own records

| Capability | Guest | Member | Organizer (own) | Manager | Super admin |
|------------|-------|--------|-----------------|---------|-------------|
| Browse, search, filter by category | ✅ | ✅ | ✅ | — | — |
| View public fundraiser (active/paused/completed/closed) | ✅ | ✅ | ✅ | ✅ | ✅ |
| View own non-public fundraiser | ❌ | ❌ | ✅ | ✅ | ✅ |
| View public organizer profile | ✅ | ✅ | ✅ | — | — |
| Donate (active only); anonymous, message, display name | ✅ | ✅ | ✅ | — | — |
| View own donation history | ❌ | ✅ | ✅ | — | — |
| Comment / reply | ✅ (Anonymous) | ✅ | ✅ | — | — |
| Like / unlike comment | ❌ | ✅ | ✅ | — | — |
| Share (channel recorded) | ✅ | ✅ | ✅ | — | — |
| Report fundraiser / comment | ❌ | ✅ (not own) | ❌ own | — | — |
| Create fundraiser | ❌ | ✅ | — | — | — |
| Edit fundraiser content / media | ❌ | ❌ | ✅* | ❌ | ❌ |
| Change status (allowed paths) | ❌ | ❌ | ✅† | ✅ | ✅ |
| Take down (status = removed) from catalog | ❌ | ❌ | ❌ | ❌‡ | ✅ |
| Turn comments on/off | ❌ | ❌ | ✅ | — | — |
| Post / edit / delete updates | ❌ | ❌ | ✅ | ❌ | ❌ |
| Manage supporting documents (max 10) | ❌ | ❌ | ✅ | view | view |
| Soft-delete fundraiser | ❌ | ❌ | ✅§ | ✅ | ✅ |
| Restore deleted fundraiser | ❌ | ❌ | ❌ | ✅ | ✅ |
| Mark fundraiser verified / unverified | ❌ | ❌ | ❌ | ✅ | ✅ |
| Request changes from organizer | ❌ | ❌ | ❌ | ✅ | ✅ |
| Submit identity verification | ❌ | ✅ | ✅ | — | — |
| Approve / reject / resubmit identity | ❌ | ❌ | ❌ | ✅ | ✅ |
| Direct message another member | ❌ | ✅‖ | ✅ | — | — |
| Contact form | ✅ | ✅ | ✅ | — | — |
| Reply / status contact messages | ❌ | ❌ | ❌ | ✅ | ✅ |
| Edit profile, avatar, bio, visibility, language, phone | ❌ | ✅ | ✅ | — | — |
| Change / set password | ❌ | ✅ | ✅ | — | — |
| Self-deactivate | ❌ | ✅ | ✅ | ❌ | ❌ |
| View / deactivate / reactivate members | ❌ | ❌ | ❌ | ✅ | ✅ |
| Hide / unhide comments | ❌ | ❌ | ❌ | ✅ | ✅ |
| Dashboard, lookup by reference | ❌ | ❌ | ❌ | ✅ | ✅ |
| Create / manage staff accounts | ❌ | ❌ | ❌ | ❌ | ✅¶ |

\* Not when under_review, removed, or deleted  
† Not when staff-closed  
‡ Managers take down via report resolution only  
§ Not when under_review  
‖ Not staff, not self  
¶ Not own role or own deactivation

---

# Document 2: Software Requirements Specification (SRS)

## 2.1 Functional requirements

### Authentication (AUTH)

- **AUTH-1:** Password sign-up requires email, password ≥8 chars, first and last name. Phone, locale (en/am/om), country code optional.
- **AUTH-2:** OTP sign-up/sign-in via email or phone. Code: 6 digits, 10 minutes, 5 wrong attempts. New request cancels unused prior codes.
- **AUTH-3:** Password sign-in accepts email or phone. Phones normalized (`09…` / `9…` → `+251…`).
- **AUTH-4:** Session = 15-minute access JWT + 30-day rotating refresh token (stored hashed).
- **AUTH-5:** Reusing a refresh token already replaced (>30s later) revokes all sessions for that user.
- **AUTH-6:** Password change revokes all devices and issues a new session. OTP-only accounts can set a password without a current one.
- **AUTH-7:** Sign-out revokes the presented refresh token.

### Fundraisers (FR)

- **FR-1:** Create with title, story, goal, currency, category (+ “other” text), beneficiary, summary, location, media, documents, publish flag.
- **FR-2:** Slug = URL-form title + timestamp; 9-char hex short code for share links.
- **FR-3:** Publish → `active` + `published_at`. Documents never block publishing.
- **FR-4:** Organizer can edit FR-1 fields plus comments setting and status.
- **FR-5:** On a verified fundraiser, changing title/story/summary/goal/category/beneficiary/location/cover/media clears verification.
- **FR-6:** Soft delete hides fundraiser from public site; only staff restore.
- **FR-7:** Updates: title ≤200, body ≤10,000, optional media; organizer CRUD.
- **FR-8:** Up to 10 supporting docs (image/PDF, 4 MB); private by default or public.
- **FR-9:** List public statuses (default `active`), page size 12 (max 100); search title/story.
- **FR-10:** `GET /:code` redirects to fundraiser page or home if not public.

### Donations (DON)

- **DON-1:** Only `active`, non-deleted fundraisers. Amount >0 ≤10,000,000; tip ≥0.
- **DON-2:** Status path: pending → processing → succeeded | failed.
- **DON-3:** Finalize is idempotent — only first transition to `succeeded` updates totals.
- **DON-4:** If new total ≥ goal and status `active` → `completed`.
- **DON-5:** Anonymous donations show as “Anonymous” everywhere.
- **DON-6:** Webhook requires `x-webhook-secret` header.

### Engagement (ENG)

- **ENG-1:** Comments 1–2,000 chars on public fundraisers with comments enabled. Reply-to-reply collapses to top-level (one nesting level).
- **ENG-2:** Like toggle; one like per user per comment.
- **ENG-3:** Shares recorded with channel ≤40 chars.
- **ENG-4:** Donor list sort `all` (newest) or `top` (largest); max 100.
- **ENG-5:** DMs: one conversation per member pair; optional fundraiser link; body ≤5,000; last-read tracking.

### Trust & safety (TS)

- **TS-1:** KYC: legal name, DOB (past), nationality, address, city, ID type/number, ID front required; back/selfie optional. Resubmit clears verified.
- **TS-2:** Staff: approved | rejected | resubmit; non-approve needs reason. Approve sets `users.is_verified`.
- **TS-3:** Fundraiser report reasons: fraud, misleading, inappropriate, hate, spam, illegal, other. Comment: harassment, hate, spam, inappropriate, misinformation, other. “Other” needs ≥10 chars detail. One report per user per item.
- **TS-4:** 15 distinct reporters → fundraiser `under_review`.
- **TS-5:** Resolve + take-down → `removed`; sibling open reports auto-resolved; all reporters notified.
- **TS-6:** “Request changes” notifies organizer; does not change status.

### Support (SUP)

- **SUP-1:** Contact: name 2–120, phone 7–40, message 10–5,000. Linked if signed in.
- **SUP-2:** Staff reply only to signed-in senders; marks `replied` + unread for user.
- **SUP-3:** `origin = admin_notice` read-only for staff.
- **SUP-4:** Unread count = contact threads + DMs.

### Administration (ADM)

- **ADM-1:** Dashboard: users, fundraisers by status, verification queue, deleted, reports, pending KYC, unread contact.
- **ADM-2:** Human refs: FR-, USR-, DON-, RPT-, MSG-, KYC-, CMT-, UPD-, CNV- from 100001. Staff lookup by ref.
- **ADM-3:** Lists filterable/paginated (default 25, max 100).
- **ADM-4:** Staff CRUD is super-admin only.

## 2.2 Non-functional requirements

- **i18n:** UI en/am/om; category names in three languages
- **Security:** bcrypt passwords (cost 10), OTP hashes (cost 8); private uploads not statically served; secrets redacted in logs; `X-Request-Id` on every response
- **Limits:** JSON 2 MB; images 8 MB; documents 4 MB
- **Errors:** Postgres client errors mapped to 400/409 with readable messages
- **Deployment:** Docker Compose — db, payment-service, api, web, admin-web with health checks
- **Auditing:** `updated_by`, `deleted_by`, `deactivated_by`, `reviewed_by`, timestamps

## 2.3 Business rules

| ID | Rule |
|----|------|
| BR-1 | Public statuses: `active`, `paused`, `completed`, `closed`. Others organizer + staff only. |
| BR-2 | Only `active` fundraisers accept donations. |
| BR-3 | Goal cannot go below amount raised; goal >0 ≤1,000,000,000. |
| BR-4 | `under_review` / `removed` / deleted → no edit, docs, or updates. |
| BR-5 | Organizer cannot delete while `under_review`. |
| BR-6 | Staff close sets `closed_by_staff`; organizer cannot change status until staff unlocks. |
| BR-7 | Catalog take-down (`removed`) is super-admin only; managers use report resolution. |
| BR-8 | Content edits clear fundraiser verification; status/comments setting do not. |
| BR-9 | Beneficiary someone_else/charity requires name; self clears name. |
| BR-10 | Category “other” requires reason ≥2 characters. |
| BR-11 | Cannot report own fundraiser/comment; one report per item per user. |
| BR-12 | 15 distinct reporters → `under_review`. |
| BR-13 | Cannot DM self, staff, or deactivated members. |
| BR-14 | Staff ↔ public portal sign-in separation. |
| BR-15 | Super admins cannot deactivate self or change own role. |
| BR-16 | KYC resubmit sets `is_verified = false` until re-approved. |
| BR-17 | Docs/KYC files must be private uploads owned by the submitting user. |
| BR-18 | Public document download only if `is_public` and fundraiser publicly visible. |
| BR-19 | Max 20 media, 10 documents, one comment reply level. |

## 2.4 Organizer status transitions

| From | Allowed to |
|------|------------|
| draft | active, hidden |
| hidden | draft, active |
| active | paused, hidden, completed, closed |
| paused | active, hidden, completed, closed |
| closed | active, paused, completed |
| completed | active, paused, closed |
| under_review, removed | none (staff only) |

**Automatic:** `active` → `completed` when goal reached; public status → `under_review` at 15 distinct reports.

## 2.5 User stories & acceptance criteria

### US-01: Sign up with password

As a visitor, I want to create an account with email so I can start fundraising.

- **AC1:** Valid email, password, names → 201, role `member`, session issued, KYC row `not_started`
- **AC2:** Duplicate email/phone → 409
- **AC3:** Password <8 or invalid phone → 400

### US-02: Sign up / sign in with OTP

- **AC1:** Request → 6-digit code, 10 min; `devCode` outside production
- **AC2:** Correct code → account/session; email/phone marked verified
- **AC3:** Wrong → 401; after 5 → 429; expired → 400
- **AC4:** Unknown/deactivated contact → 404; staff → 403

### US-03: Stay signed in

- **AC1:** Expired access → client refreshes once and retries
- **AC2:** Bad refresh → 401 and client signs out

### US-04: Create fundraiser

- **AC1:** Title 5–150, story 50–20k, goal >0 ≤1e9 else 400 with field errors
- **AC2:** `publish=true` → active + published_at; else draft
- **AC3:** First image = cover; YouTube normalized; invalid dropped
- **AC4:** Docs not owned by user ignored

### US-05: Manage fundraiser

- **AC1:** Disallowed status → 400
- **AC2:** Staff-closed status change → 403
- **AC3:** Content edit on verified → clears verification; status-only keeps it
- **AC4:** Non-owner / under_review / removed / deleted → 403

### US-06: Donate

- **AC1:** Active + successful charge → succeeded; totals increase
- **AC2:** Identifier ending `0000` → failed; 502; totals unchanged
- **AC3:** Non-active → 404 / “not accepting”
- **AC4:** Anonymous → “Anonymous” in lists
- **AC5:** Goal reached → completed

### US-07: Comment & like

- **AC1:** Guests = Anonymous; members = “First L.”
- **AC2:** Comments disabled → 403; non-public → 404
- **AC3:** Like toggles; guest like → 401

### US-08: Report content

- **AC1:** Valid reason → 201 with RPT- ref
- **AC2:** Duplicate → 409; own → 400; other <10 chars → 400
- **AC3:** 15th distinct reporter → under_review

### US-09: Get verified (identity)

- **AC1:** Submit with own ID front → pending
- **AC2:** Approve → verified; reject/resubmit shows reason
- **AC3:** ID number masked to member (`****1234`)

### US-10: Staff moderate report

- **AC1:** under_review / resolved / dismissed records reviewer + notice to reporter
- **AC2:** Take-down resolves siblings
- **AC3:** Unhide restores comment + notifies

### US-11: Staff verify fundraiser

- **AC1:** Queue = fundraisers with ≥1 document
- **AC2:** Verify sets `is_verified`; request changes ≥10 chars, notice, status unchanged; deactivated organizer → 409

### US-12: Super admin manages staff

- **AC1:** Create manager/super_admin with unique email + password ≥8
- **AC2:** Self deactivate/role change → 400
- **AC3:** Manager on `/api/admin/staff` → 403

### US-13: Messaging

- **AC1:** Same peer → same conversation
- **AC2:** Self → 400; staff → 400; deactivated peer → 409; outsider → 403

### US-14: Deactivate account

- **AC1:** Sessions revoked; later sign-in → 403
- **AC2:** Staff can restore from Deactivated users

---

# Document 3: Product — User Flows

## 3.1 Fundraiser lifecycle (states)

```
[*] → draft (publish=false) | active (publish=true)
draft ↔ hidden ↔ active
active ↔ paused ↔ completed ↔ closed (and combinations per BR-4)
any public → under_review (15 reports / staff)
under_review → removed (staff take-down) | restored by staff to other statuses
Soft delete (deleted_at) is orthogonal; organizer cannot delete while under_review
```

## 3.2 Public web flows

### F1 — Password sign-up
`/signup` → Password tab → form → `POST /api/auth/signup` → tokens in localStorage → home/dashboard

### F2 — OTP sign-up / sign-in
`/signup` or `/signin` → Email/Phone code → `POST /api/auth/otp/request` → enter code → `POST /api/auth/otp/verify` → session

### F3 — Password sign-in
`/signin` → email or phone + password → `POST /api/auth/signin`  
Errors: 401 invalid, 403 deactivated, 403 staff, 401 no password yet

### F4 — Create fundraiser
`/start` (auth required):

1. **Basics** — category (+ other), beneficiary, location
2. **Goal** — currency; presets ETB 5k/25k/50k/100k, USD 100/500/1k/5k
3. **Story** — title, summary, story
4. **Media** — `POST /api/uploads/image`, YouTube
5. **Documents** — optional `POST /api/uploads/document`, private/public
6. **Review** — Publish or Save draft → `POST /api/fundraisers` → `/fundraisers/:slug`

### F5 — Manage fundraiser
`/fundraisers/:slug/manage` → edit (`PATCH /api/fundraisers/:id`, confirm if verified) → status controls → updates CRUD → documents CRUD → soft delete

### F6 — Discover
Home (12 active + categories) → `/donate` → `/search?q=` → card → `/fundraisers/:slug`

### F7 — Donate
`/donate/:slug` → amount presets → name/anonymous/message → method (Telebirr default, M-Pesa, Chapa, card, CBE/BOA/Awash) → `POST /api/donations` → success or error

### F8 — Comment / reply / like
Fundraiser page → `POST /comments` (+ parentId) → `POST /comments/:id/like`

### F9 — Share
Share dialog → copy `shortUrl` or open channel → `POST /api/fundraisers/:id/share`

### F10 — Report
Report dialog → reason + details → `POST .../report` or `.../comments/:id/report` → MSG/RPT confirmation → outcome later in Messages

### F11 — Identity verification
`/kyc` → form + private uploads → `POST /api/kyc/submit` → pending → staff decision visible on `/kyc` & Settings

### F12 — Messages
`/messages` → support (`/api/contact/mine`) + DMs → open/read/send; start from profile/fundraiser via `POST /api/messages/conversations`; badge from `/api/messages/unread-count`

### F13 — Contact
`/contact` → name, phone, message → `POST /api/contact` → MSG- ref

### F14 — Profile & settings
`/profile` → `PATCH /api/auth/me`; `/settings` → password, deactivate; `/profile/:userId` public + active fundraisers

### F15 — Personal dashboards
`/dashboard`, `/my-fundraisers`, `/my-donations`

## 3.3 Admin console flows

### A1 — Staff sign-in
`/signin` → `POST /api/admin/signin` → shell; Staff page SA-only

### A2 — Dashboard & ref lookup
`/` → `GET /api/admin/dashboard`; top bar `GET /api/admin/lookup?ref=`

### A3 — Fundraiser catalog
`/fundraisers` → filters → detail → `PATCH` pause/resume, close/reopen, delete/restore, take-down (SA)

### A4 — Fundraiser verification
`/verifications/fundraisers` → docs → Verify / Remove / Request changes

### A5 — Identity verification
`/verifications/identity` → review → `POST /kyc/:userId/review`

### A6 — Reported content
`/moderation/fundraisers|comments` → detail → under_review / dismiss / take-down / unhide via `PATCH /reports/:id`

### A7 — Users
`/users` → detail → deactivate/reactivate

### A8 — Deactivated users
`/deactivated-users` → restore

### A9 — Recycle bin
`/recycle-bin` → restore fundraiser

### A10 — Contact inbox
`/messages` → reply / archive / status

### A11 — Staff management (SA)
`/staff` → create / edit role / password / active

---

# Document 4: Technical Design

## 4.1 Architecture

| Service | Path | Port | Role |
|---------|------|------|------|
| web | `/web` | 5173 | Public React SPA (en/am/om) |
| admin-web | `/admin-web` | 5174 | Staff console |
| api | `/backend` | 4000 | Auth, fundraisers, donations, KYC, admin, short links |
| payment-service | `/payment-service` | 4001 | Mock card / Telebirr / M-Pesa / banks / Chapa |
| db | `/db` | 5432 | PostgreSQL 16 |
| mobile | `/mobile` | — | Placeholder |

**Flow:** Web & Admin → REST + Bearer JWT → API → SQL → Postgres; API → payment intents → payment-service; webhook secret for async finalize; uploads on volume (`/uploads` public, `/uploads/private` gated).

**Startup:** API waits for DB → `bootstrap.js` idempotent schema + optional demo seed.

**Middleware order:** CORS → JSON 2 MB → request logger (`api_request_logs`, redaction, `X-Request-Id`) → block static private → static `/uploads` → routers → error handler.

**Frontend sessions:** localStorage tokens; 401 → single shared refresh → retry once.

## 4.2 Authentication & authorization

| Mechanism | Detail |
|-----------|--------|
| Access JWT | HS256; claims `{id, email, role, firstName, lastName, locale}`; default 15m; `Authorization: Bearer` |
| authRequired | Verify JWT + reload active user from DB (deactivation immediate) |
| optionalAuth | Attach user if valid else guest |
| authRequiredAllowQuery | `?access_token=` for private file `<img>`/`<a>` |
| Refresh | 48 random bytes; SHA-256 in DB; rotate on use; reuse detection (AUTH-5) |
| Passwords / OTP | bcrypt 10 / 8 |
| requireStaff | manager, super_admin, admin |
| requireSuperAdmin | super_admin, admin |
| Private files | Staff all; else owner of linked doc/KYC or filename prefix `{userId}-` |
| Webhook | `x-webhook-secret` |

## 4.3 Entity relationship (summary)

```
users 1──1 kyc_verifications
users 1──* campaigns (organizer)
users 1──* donations (donor, nullable)
users 1──* refresh_tokens
categories 1──* campaigns
campaigns 1──* donations | campaign_updates | comments | campaign_media
             | campaign_verification_docs | shares | content_reports
comments 1──* comment_likes | replies (parent_id)
contact_messages 1──* contact_message_replies
user_conversations 1──* user_messages
content_reports ──o contact_messages (admin notices)
```

**FK delete behavior (selected):** CASCADE for media/docs/updates/comments/shares/reports on campaign delete; RESTRICT organizer while campaigns exist; SET NULL for donor_id, reporter_id, many audit columns. App prefers soft delete / deactivate over hard delete.

## 4.4 Database tables & fields

All tables have `created_at`; most have `updated_at` (trigger). Nine tables have human `ref` (prefix-NNNNNN from sequences starting 100001).

### Enums

- `user_role`: member, donor, organizer, admin, manager, super_admin
- `kyc_status`: not_started, pending, approved, rejected, resubmit
- `id_document_type`: passport, national_id, drivers_license, residence_permit
- `campaign_status`: draft, active, paused, hidden, completed, closed, under_review, removed
- `beneficiary_type`: self, someone_else, charity
- `donation_status`: pending, processing, succeeded, failed, refunded

### users (+ref USR-)

| Column | Type | Notes |
|--------|------|-------|
| id | UUID PK | |
| email | CITEXT UNIQUE | nullable for phone-only |
| password_hash | TEXT | null for OTP-only |
| first_name, last_name | VARCHAR(100) | NOT NULL |
| phone | VARCHAR(30) | unique when non-empty |
| avatar_url, bio | TEXT | avatar must be `/uploads/...` |
| profile_visibility | VARCHAR(20) | private \| public |
| country_code | CHAR(2) | default ET |
| locale | VARCHAR(10) | en \| am \| om |
| role | user_role | default member |
| email_verified, phone_verified, is_verified, is_active | BOOLEAN | |
| deactivated_at | TIMESTAMPTZ | |
| deactivated_by, updated_by | UUID → users | |

### Other core tables

| Table | Key columns | Relationships |
|-------|-------------|---------------|
| **auth_otps** | channel, destination, purpose, code_hash, attempts, expires_at, consumed_at | No FK to users |
| **refresh_tokens** | user_id, token_hash, expires_at, revoked_at, replaced_by | → users CASCADE |
| **kyc_verifications** (+KYC-) | status, legal names, DOB, nationality, address, ID docs URLs, rejection_reason, reviewed_by | 1:1 users |
| **categories** | slug, name_en/am/om, icon, sort_order | → campaigns |
| **campaigns** (+FR-) | organizer_id, category_*, title, slug, short_code, story, goal/raised, currency, status, is_verified, closed_by_staff, beneficiary_*, location_*, allow_comments, published_at, deleted_at/by, updated_by | → users, categories |
| **campaign_media** | media_url, media_type image\|youtube, caption, sort_order | → campaigns CASCADE |
| **campaign_verification_docs** | file_url, file_name, mime, size, is_public | → campaigns CASCADE |
| **donations** (+DON-) | campaign_id, donor_id, amount, tip_amount, currency, is_anonymous, donor_display_name, status, payment_intent_id, payment_provider | → campaigns RESTRICT, users SET NULL |
| **campaign_updates** (+UPD-) | author_id, title, body, media_url | → campaigns CASCADE |
| **comments** (+CMT-) | user_id, parent_id, body, is_hidden, donation_id | → campaigns CASCADE |
| **comment_likes** | PK (comment_id, user_id) | CASCADE |
| **shares** | channel | → campaigns CASCADE |
| **content_reports** (+RPT-) | target_type, campaign_id, comment_id, reporter_id, reason, status, resolution_notes | CHECK target consistency; unique per reporter+target |
| **contact_messages** (+MSG-) | user_id, name, phone, message, status, origin, unread_for_user, related_report_id | |
| **contact_message_replies** | message_id, author_id, body | |
| **user_conversations** (+CNV-) | user_low_id, user_high_id (ordered unique pair), campaign_id, last_message_*, *_last_read_at | |
| **user_messages** | conversation_id, sender_id, body | no updated_at |
| **api_request_logs** | request_id, requester_*, method, path, status_code, duration_ms, bodies JSONB redacted | |

### Seeded categories (14)

medical, emergency, education, memorial, animals, business, community, creative, family, corridor-development, church, mosque, non-profit, other

## 4.5 API object mapping (FE ↔ BE ↔ DB)

API uses **camelCase**; DB uses **snake_case**. Money = JSON number; IDs = UUID strings; timestamps ISO-8601.

**User:** id, ref, email, firstName, lastName, phone, avatarUrl, bio, profileVisibility, countryCode, locale, role, emailVerified, phoneVerified, isVerified, hasPassword, createdAt (+ admin fields)

**Fundraiser:** id, ref, organizerId, title, slug, shortCode, shortUrl, story, summary, goalAmount, amountRaised, progressPercent, currency, donorCount, coverImageUrl, media[], documents[], status, isVerified, closedByStaff, deletedAt, beneficiary*, location*, allowComments, category, organizer{}, publishedAt, createdAt, updatedAt

**Donation / Comment / Kyc / VerificationDoc / Report / ContactMessage / Conversation / Message** — as mapped in backend `map*` helpers (see architecture doc and route mappers).

**Pagination:** `{page, limit, total}`  
**Errors:** `{error, errors?: [{field, message}]}`

## 4.6 API specification (summary)

Base: `http://localhost:4000`  
Auth: – none · opt · user · staff · SA

### System
- `GET /health`, `GET /api`, `GET /:code` (302 short link)

### `/api/auth`
signup, signin, refresh, signout, otp/request, otp/verify, me (GET/PATCH), me/password, me/deactivate, profiles/:id

### `/api/fundraisers`
categories, list, mine, :slugOrId, POST create, PATCH/DELETE/:id, restore, updates CRUD, verification-docs CRUD, public documents GET, comments, like, report, comment report, share, donations list

### `/api/donations`
POST create, GET mine, POST webhook

### `/api/kyc`
GET me, POST submit

### `/api/uploads`
POST image, POST document, GET private/:filename

### `/api/contact`
POST, GET mine, unread-count, mark-read

### `/api/messages`
unread-count, conversations CRUD-ish, messages, read

### `/api/admin`
signin, me, lookup, dashboard, staff (SA), users, deactivated-users, recycle-bin, fundraisers, request-changes, reports, comments, kyc review, contact + reply

### Payment service `:4001`
`GET /health`, `GET /v1/providers`, `POST /v1/payment-intents`, `GET /v1/payment-intents/:id`  
Sandbox decline: identifier ending in `0000` → 402

---

# Document 5: Testing

## 5.1 Validation rules (selected)

| Area | Field | Rule |
|------|-------|------|
| Sign-up | email | valid, unique |
| | password | ≥8 |
| | phone | `+\d{10,15}` after normalize, unique |
| OTP | code | 4–8 chars; 6-digit; 10 min; 5 attempts |
| Fundraiser | title / story / goal | 5–150 / 50–20k / >0 ≤1e9 |
| | media / docs | ≤20 / ≤10 |
| Comment | body | 1–2000 |
| Report | other details | ≥10 |
| Donation | amount / tip | >0 ≤10M / ≥0 ≤10M |
| KYC | DOB | past ISO date; ID front required own private upload |
| Upload | image / document | ≤8 MB image / ≤4 MB image|PDF |
| Contact | name/phone/message | 2–120 / 7–40 / 10–5000 |
| Admin | request-changes message | 10–2000 |
| Lists | page / limit | ≥1 / 1–100 |

## 5.2 Test cases by flow

### Authentication
| ID | Scenario | Expected |
|----|----------|----------|
| TC-AUTH-01 | Valid password signup | 201, member, KYC not_started |
| TC-AUTH-02 | Duplicate email | 409 |
| TC-AUTH-03 | Short password | 400 |
| TC-AUTH-04 | Phone `0911223344` | stored `+251911223344` |
| TC-AUTH-06–11 | Sign-in variants | 200 / 401 / 403 as designed |
| TC-AUTH-12–18 | OTP request/verify/expiry/attempts | as AUTH-2 |
| TC-AUTH-19–21 | Refresh rotate / reuse / silent renew | as AUTH-4/5 |
| TC-AUTH-22–26 | Password change & deactivate | sessions revoked correctly |
| TC-AUTH-27–29 | Profile avatar/phone/visibility | validation & privacy |

### Fundraisers
| ID | Scenario | Expected |
|----|----------|----------|
| TC-FR-01–09 | Create draft/publish/validation/YouTube/docs | as FR rules |
| TC-FR-10–19 | Visibility, status transitions, verification clear | as BR-1–8 |
| TC-FR-20–22 | Soft delete / under_review delete / restore | organizer vs staff |
| TC-FR-23–30 | Updates, docs public/private, list filters, short link | as FR-7–10 |

### Donations
| ID | Scenario | Expected |
|----|----------|----------|
| TC-DON-01–05 | Telebirr/card/decline/bank/unsupported | succeed or fail correctly |
| TC-DON-06–10 | Non-active, amount, anonymous, goal complete | as DON rules |
| TC-DON-11–15 | Webhook secret, idempotency, tip vs raised | as DON-3/6 |

### Engagement
| ID | Scenario | Expected |
|----|----------|----------|
| TC-ENG-01–10 | Guest/member comment, nest, like, share, disabled | as ENG rules |

### Reports & moderation
| ID | Scenario | Expected |
|----|----------|----------|
| TC-RPT-01–13 | Report, duplicate, 15-threshold, staff actions, notices | as TS rules |

### KYC
| ID | Scenario | Expected |
|----|----------|----------|
| TC-KYC-01–12 | Submit, validate, mask, approve/reject, private files | as TS-1/2 |

### Messaging & contact
| ID | Scenario | Expected |
|----|----------|----------|
| TC-MSG-01–07 | Conversation rules, unread, preview | as ENG-5 |
| TC-CON-01–07 | Guest/member contact, staff reply limits | as SUP |

### Admin
| ID | Scenario | Expected |
|----|----------|----------|
| TC-ADM-01–22 | Sign-in separation, SA-only staff/take-down, restore, lookup, queues | as ADM + capabilities |

### Non-functional
| ID | Scenario | Expected |
|----|----------|----------|
| TC-NF-01–09 | Bad JSON, size limits, logging redaction, CORS, i18n, path traversal, health | as NFR |

---

# Appendix A: Known gaps vs README / intended product

1. **Platform tip not offered in UI** — API accepts `tipAmount`; web always sends `0`.
2. **OTP / staff replies not delivered** — console log (+ `devCode` non-prod) only; no SMS/email provider.
3. **Payments are mock** — in-memory intents; webhook unused in happy path (finalize in-request).
4. **No general rate limiting** — OTP attempts capped per code only.
5. **Organizers can donate to own fundraiser** — not blocked.
6. **Unused / partial features:** `campaigns.end_date`, `comments.donation_id`, update `media_url` UI, `refunded` donation status.
7. **Comment reports never auto-escalate** — 15-report threshold is fundraiser-only; members cannot edit/delete own comments.

---

# Appendix B: Demo accounts (development)

| Email | Password | Notes |
|-------|----------|-------|
| sara@example.com | Password123! | Organizer, KYC approved |
| dawit@example.com | Password123! | Donor |
| admin@hulufund.com | Password123! | Super admin |
| manager@hulufund.com | Password123! | Manager |

---

# Appendix C: Brand

| Token | Hex | Use |
|-------|-----|-----|
| Primary | `#abc902` | Main actions, brand “hulu” |
| Secondary | `#9e0c69` | Brand “Fund”, secondary CTAs |
| Ink | `#102416` | Body text |

---

*End of huluFund Product & Technical Documentation*
