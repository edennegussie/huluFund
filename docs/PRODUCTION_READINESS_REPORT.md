# huluFund — Production Readiness Assessment & Remediation Report

Date: 2026-11-13 · Scope: `backend`, `payment-service`, `web`, `admin-web`, `db`, Docker/ops (the `mobile/` folder is an empty placeholder).

All results below were produced in an isolated environment: a disposable Postgres (`127.0.0.1:5440`, in-memory storage) and separately tagged Docker images. The running development stack was used only for read-only reproduction (GET requests and sign-ins); no development or production data was modified.

---

## A. Executive summary

**Decision: NOT READY FOR PRODUCTION** (ready for an internal staging / sandbox deployment).

The application is functionally broad and the code is generally clear, but the audit found seven critical problems, including:

- a zero-click path to steal a super-admin session;
- a published super-admin password seeded by default;
- a boot step that silently multiplied every USD fundraiser by 50;
- a payment layer that approves any card without moving money.

All of the critical problems that can be fixed inside the codebase are now fixed and covered by automated tests. What still blocks production cannot be solved in code alone:

1. **No real payment provider.** The payment service is a sandbox that approves any card not ending in `0000`. Production now *refuses to start* it unless sandbox mode is explicitly allowed, but real donations need a live integration (with provider-hosted card entry for PCI scope).
2. **No SMS/email delivery.** One-time codes can't be delivered, so OTP sign-in is disabled in production, and there is no password-reset path.
3. **Business decisions outstanding.** Where card payments and platform tips settle (huluFund "does not hold funds"), and whether organizers are notified when staff remove a fundraiser.

---

## B. Application inventory

| Component | Tech | Port | Notes |
|---|---|---|---|
| `backend` | Node 20, Express 4, `pg`, JWT + rotating refresh tokens, multer 2 | 4000 | ~100 REST endpoints under `/api/*`, short links at `/:code`, idempotent boot migrations in `src/bootstrap.js` |
| `payment-service` | Express 4, in-memory | 4001 | Sandbox "intents" for card, telebirr, mpesa, cbe, boa, awash, chapa |
| `web` | React 18, Vite 5, react-router 6, i18next (en/am/om) | 5173 | Public site: discovery, create wizard, donate, dashboard, messages, KYC, settings |
| `admin-web` | React 18, Vite 5 | 5174 | Staff console: fundraisers, verification, reports, users, staff, KYC, contact inbox, request logs |
| `db` | PostgreSQL 16 | 5434 | `db/init/01_schema.sql`, `02_seed.sql` (categories) + boot migrations |

Roles: `member` (legacy `donor`/`organizer`), `manager`, `super_admin` (legacy `admin`).
Fundraiser lifecycle: `draft → active ⇄ paused/hidden → completed/closed`, plus the staff-controlled `under_review` and `removed` states, with soft delete via `deleted_at`.

---

## C. Detailed findings & remediation tracker

Status meanings:
- **Verified**: fixed, with an automated test or a reproducible check proving it.
- **Fixed**: changed and builds or lints cleanly, but has no runtime test.
- **Blocked**: needs an external dependency or a business decision.
- **Open**: not addressed in this pass.

### Critical

**C-1 Session-token theft through image URLs**
- **Module:** `web`/`admin-web` `src/api/client.js` (`mediaUrl`), backend media validation.
- **Evidence:** `mediaUrl()` appended `?access_token=<JWT>` to *any* URL containing `/api/uploads/private/`, including foreign hosts, and the API accepted arbitrary cover and gallery URLs.
- **Repro:** set a fundraiser cover to `https://attacker/api/uploads/private/x.png`. Every viewer's browser, including staff in the admin console, then sends its token to the attacker.
- **Impact:** account takeover up to super admin, with no click needed.
- **Fix:**
  - The token is attached only when the resolved URL starts with `${API_URL}/api/uploads/private/`. Non-http(s) and protocol-relative URLs are dropped.
  - The API accepts images only as `/uploads/<file>` or credential-free `https://` URLs that do not point at private uploads (`isSafeImageUrl`, `utils/media.js`), on create, edit, and fundraiser updates.
- **Verification:** `fundraisers.test.js` › *media URLs* (3 tests) and `security.test.js` › *image URL rules*. The real `mediaUrl` from both apps was executed under Node: an attacker-host URL is returned without a token, and the API's own private URL gets one.
- **Complexity:** S. **Status:** Verified.

**C-2 Stored XSS in the staff console**
- **Module:** admin `FundraiserDetailPage`, `ReportedFundraiserDetailPage`, `FundraiserVerificationDetailPage`.
- **Evidence:** media items matching `/youtu/i` were rendered as `<a href={item.url}>`, so a `javascript:…youtu…` URL ran when staff clicked it.
- **Fix:** `safeExternalUrl()` permits only http(s) links. The backend media allow-list (C-1) also stops such URLs from being stored.
- **Verification:** executed check covering `javascript:` with mixed case and a leading space; admin build passes.
- **Complexity:** S. **Status:** Verified.

**C-3 Super-admin account with a published password seeded by default**
- **Module:** `bootstrap.js`, `docker-compose.yml`.
- **Evidence:** `SEED_DEMO_DATA !== 'false'` made seeding the default, and compose set it to `true`. The README lists the account. Sign-in with it succeeded against the running dev API.
- **Fix:** `config/env.js` → `shouldSeedDemoData()`: seeding happens only if `SEED_DEMO_DATA=true`, or when the variable is unset outside production. Production startup rejects `SEED_DEMO_DATA=true`, and compose no longer forces it.
- **Verification:** `security.test.js` (seeding matrix). Production smoke run: 0 users in a fresh database, and the demo admin sign-in returns 401.
- **Complexity:** S. **Status:** Verified.

**C-4 Boot migration rewrote USD fundraisers (×50) and relabelled donations as ETB**
- **Module:** `bootstrap.js`.
- **Impact:** every API restart corrupted goal and raised amounts, while the UI still offers USD.
- **Fix:** both UPDATE statements were removed. Migrations never rewrite business data.
- **Verification:** `fundraisers.test.js` › *leave USD fundraisers and their totals untouched*.
- **Limitation:** databases that already ran the old code still contain converted values, which cannot be reconstructed automatically (see section J).
- **Complexity:** S. **Status:** Verified.

**C-5 Stock photos and a YouTube video injected into every fundraiser without media**
- **Module:** `bootstrap.js` `ensureDemoMedia`.
- **Fix:** restricted to the two demo fundraiser slugs, and only runs during demo seeding.
- **Verification:** `fundraisers.test.js` › *never attach demo photos to real fundraisers*.
- **Complexity:** S. **Status:** Verified (existing polluted rows: see section J).

**C-6 Payments are simulated**
- **Module:** `payment-service`.
- **Evidence:**
  - Any card not ending in `0000` "succeeds".
  - The service had no authentication, open CORS, a published port, and in-memory state.
  - Card number and CVC pass through the API, which puts it in PCI scope.
  - Anyone could therefore inflate any fundraiser's totals.
- **Fixes in code:**
  - The service refuses to start with `NODE_ENV=production` unless `ALLOW_SANDBOX_PAYMENTS=true`.
  - Every `/v1` call requires `x-api-key` (`PAYMENT_SERVICE_API_KEY`, compared in constant time).
  - CORS removed, JSON body limit 100 kB, destination account numbers no longer stored, idempotency keys honored.
  - The API applies a 15 s timeout to payment calls.
  - Compose binds the port to `127.0.0.1`.
- **Verification:**
  - `donations.test.js`: API key required; idempotency; production refusal.
  - Production smoke run: the service exits 1 without the flag, and an end-to-end card donation succeeds through the key-authenticated containers.
- **Remaining:** integrate a live provider using hosted fields or tokenization, with signed webhooks.
- **Complexity:** L. **Status:** Blocked (external provider + business decision on settlement).

**C-7 Published development secrets accepted in production**
- **Module:** `index.js`, `routes/donations.js`.
- **Evidence:** `JWT_SECRET` and `PAYMENT_WEBHOOK_SECRET` defaults from `.env.example`/compose were never checked, so anyone could forge tokens or the payment webhook.
- **Fix:** `assertProductionConfig()` refuses to start when:
  - secrets are missing, published, or too short;
  - `CORS_ORIGIN` is `*` or empty;
  - demo seeding is forced on;
  - the database password is the published one.

  The webhook secret is also compared in constant time.
- **Verification:** `security.test.js` › *production configuration* (2 tests). Smoke run: the API exits 1 and lists the 4 problems.
- **Complexity:** S. **Status:** Verified.

### High

| ID | Finding | Evidence / impact | Fix | Verification | Status |
|---|---|---|---|---|---|
| H-1 | `GET /api/fundraisers/mine` crashed (ReferenceError) | `fundraisers` undefined, so "My fundraisers" always returned 500 | Declare the variable | Test + mutation check (re-introducing the bug fails the test) | Verified |
| H-2 | `PATCH /api/fundraisers/:id` crashed *after COMMIT* | Edits saved, but the organizer saw an error | Load the mapped fundraiser before responding | Test + mutation check | Verified |
| H-3 | `GET /api/admin/fundraisers/:id` crashed | Reproduced as a 500 on the dev API; staff could not open a fundraiser | Declare `fundraiser` | Test + mutation check | Verified |
| H-4 | No rate limiting anywhere | OTP (6 digits) and passwords brute-forceable | `middleware/rateLimit.js` on sign-in (per IP and per account), sign-up, refresh, OTP request/verify, contact, comments, reports, donations, messages, uploads; 429 + `Retry-After` | `auth.test.js` (3 tests) + mutation check | Verified (in-memory, one limiter per process) |
| H-5 | OTP codes printed to logs in every environment; no delivery provider | Codes are useless in production, and logs leak them | Production `otp/request` returns 503 before generating a code | `auth.test.js`, production smoke run | Verified; delivery **Blocked** |
| H-6 | No password reset | Locked-out users can't recover | — | — | Blocked (needs a delivery channel, H-5) |
| H-7 | Fundraiser creation not transactional | A publish could leave an active fundraiser without receiving accounts | Single transaction for campaign, media, documents, and accounts | Test + mutation check | Verified |
| H-8 | No tests, no CI | — | 49 integration tests (`backend/test`), CI workflow | `npm test`: 49/49 pass | Verified (CI not run: no git repository) |
| H-9 | Staff deactivation, password reset, and role change left refresh tokens valid | A removed staff member could keep refreshing sessions | `revokeAllRefreshTokens` on those changes and on member deactivation | `auth.test.js` (3 tests) + mutation check | Verified |
| H-10 | `access_token` query parameter stored in request logs | Logged tokens could be replayed | Redacted in `query_params` and in the logged URL | `security.test.js` | Verified |
| H-11 | multer 1.x has known vulnerabilities; `uuid` advisory | `npm audit` | multer 2.x; `uuid` replaced by `crypto.randomUUID` | `npm audit --omit=dev`: 0 vulnerabilities (backend, payment-service); upload tests pass | Verified |

### Medium

| ID | Finding | Fix | Verification | Status |
|---|---|---|---|---|
| M-1 | Create wizard could double-submit and create duplicate fundraisers | In-flight guard (ref + disabled buttons) | Build | Fixed |
| M-2 | Donate page spun forever on an unknown or failed fundraiser | Error state with the API message | Build | Fixed |
| M-3 | Open redirect via `?next=//evil.example` after sign-in/up | `utils/safeNextPath.js` | Build | Fixed |
| M-4 | Payment client had no timeout; raw network errors shown to donors | `AbortSignal.timeout`; unreachable provider → 503 with a plain message; decline → 402; invalid details → 400 | Decline path tested; 503 path not tested | Fixed |
| M-5 | Migrations ran unlocked on every instance | Postgres advisory lock | Concurrent-run test | Verified |
| M-6 | `api_request_logs` (personal data) grew forever | Maintenance job: logs > `API_LOG_RETENTION_DAYS` (90), OTPs > 1 day, dead refresh tokens | `security.test.js` › maintenance | Verified |
| M-7 | No graceful shutdown; `/health` ignored the database | SIGTERM drain + pool close; `/health` runs `SELECT 1` (503 if down) | Smoke run: drained, exit 0; tests | Verified |
| M-8 | Arbitrary `X-Request-Id` echoed and stored | Accepted only if `[\w.:-]{1,64}`, otherwise a fresh UUID | Test | Verified |
| M-9 | Upload type trusted from the client's MIME header | Magic-byte check; rejected files deleted | Tests | Verified |
| M-10 | No security headers | API: `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, HSTS in production; uploads served with `CSP: sandbox`. nginx: anti-framing + `nosniff` | Tests; `nginx -t` passes for both configs | Verified |
| M-11 | Payment service and DB published on all interfaces | Compose binds both to `127.0.0.1` | `docker compose config` | Fixed |
| M-12 | Non-reproducible builds (no lockfiles, `npm install` in images, no admin `.dockerignore`) | Lockfiles; `npm ci` in all Dockerfiles; `.dockerignore` updates | `npm ci --dry-run` ×4; both images built | Verified |
| M-13 | Organizer not told when staff remove their fundraiser | — | — | Blocked (business decision: channel and wording) |
| M-14 | `GET /api/contact/mine` N+1 queries; several `/mine` lists unpaginated | — | — | Open |
| M-15 | Search avatars used raw `/uploads/...` paths (broken images) | `mediaUrl()` | Build | Fixed |

### Low / informational

| ID | Finding | Status |
|---|---|---|
| L-1 | `react-router-dom` 6 open-redirect advisories; Vite/esbuild advisories (dev server only; production serves static files from nginx). Fixes need major upgrades (RR 7, Vite 8). App redirect input is already sanitized (M-3) | Open (roadmap) |
| L-2 | Access and refresh tokens kept in `localStorage`. With C-1/C-2 fixed the exposure is lower; httpOnly cookies would be the long-term design | Open (architectural) |
| L-3 | Rate limits and payment intents are in memory; lost on restart and not shared across instances | Documented (README checklist) |
| L-4 | Donate page pre-fills a sandbox test card; must go when a real provider is integrated | Open (tied to C-6) |
| L-5 | Profile search is derived client-side from fundraiser results | Informational |
| L-6 | 4 unused-variable lint warnings in the frontends | Informational |

---

## D. Workflow coverage matrix

| Workflow | Automated test | Other verification | Result |
|---|---|---|---|
| Sign up / sign in / refresh rotation / sign out | ✔ `auth.test.js` | Production smoke run | Pass |
| Staff vs member sign-in separation | ✔ | — | Pass |
| OTP sign-up / sign-in | ✔ dev flow; ✔ production 503 | Smoke run | Pass (delivery blocked) |
| Password reset | — | — | **Missing feature** |
| Create fundraiser (draft / publish / receiving accounts / atomicity) | ✔ | Smoke run | Pass |
| Edit fundraiser, ownership enforcement | ✔ | — | Pass |
| Fundraiser updates (photo validation) | ✔ | — | Pass |
| Card / mobile-money donation, decline, goal completion | ✔ | Smoke run (end to end through containers) | Pass (sandbox) |
| Payment webhook (auth, idempotency, no downgrade) | ✔ | — | Pass |
| Public / private uploads, access control, log redaction | ✔ | — | Pass |
| Staff: fundraiser detail, staff management permissions, session revocation | ✔ | Dev-API reproduction of H-3 | Pass |
| Comments, likes, reports → `under_review`, moderation actions | Rate limit only | Code review | Not covered by tests |
| KYC submission & review | — | Code review | Not covered |
| Direct messages, contact inbox, notices | Contact rate limit only | Code review | Not covered |
| Short links, sharing | — | — | Not covered |
| Frontend UI flows | — | `vite build` for both apps; logic check of `mediaUrl` / `safeExternalUrl` | No UI test runner exists |

---

## E. Security assessment

**Fixed and verified:**
- Token exfiltration (C-1) and staff-console XSS (C-2).
- Default credentials and demo seeding (C-3).
- Forgeable secrets (C-7).
- Brute force (H-4).
- Session revocation (H-9).
- Token logging (H-10).
- Vulnerable dependencies (H-11).
- Upload content spoofing (M-9).
- Security headers (M-10).
- Internal service exposure (M-11, C-6 partial).
- Webhook comparison timing.

**Confirmed already sound:**
- Every authenticated request reloads the user and rejects deactivated accounts, so role and active-state changes apply immediately.
- Refresh tokens are hashed and rotate one-time.
- Passwords are hashed with bcrypt.
- Queries are parameterized throughout; no SQL concatenation of user input was found.
- Private documents are owner- or staff-only.
- Donation responses never expose organizer account numbers (tested).

**Residual risk:**
- Payments (C-6) and PCI scope.
- `localStorage` tokens (L-2).
- Per-process rate limits (L-3).
- Frontend router advisory pending a major upgrade (L-1).

No penetration test against deployed infrastructure was performed; none was available or authorized.

---

## F. Testing assessment

- **Before:** no tests, no CI, no lockfiles. Three endpoints returned 500 on every call without being noticed.
- **Now:** 49 backend integration tests (`node:test` + `supertest`) across `auth`, `fundraisers`, `donations`, `security`.
  - Each test file creates and drops its own database, applies the real schema and migrations, and runs the payment service in-process.
  - Runtime is about 6 s.
- **Proving the tests catch the original defects:** six fixes (the three crashes, atomic create, staff revocation, sign-in limit) were reverted one at a time; each reversion made exactly one test fail, and the code was restored byte for byte.
- **CI:** `.github/workflows/ci.yml` runs the suite against a Postgres service, `npm audit` for the API, and both frontend builds. It has not been executed, because the project is not a git repository.
- **Gaps:**
  - No frontend tests (component or E2E).
  - No tests for KYC, messages, reports/moderation, or short links.
  - No load testing.

---

## G. Scorecard (0–100)

| Area | Before | After | Evidence |
|---|---|---|---|
| Security | 20 | 72 | Seven critical/high exposures closed with tests; payments/PCI and token storage remain |
| Data integrity | 35 | 85 | Destructive boot UPDATE and demo-media injection removed; atomic create; idempotent donation finalization tested |
| Reliability / ops | 40 | 75 | DB-aware health, graceful shutdown, migration lock, log retention, payment timeouts; single-instance limiter |
| Functional completeness | 60 | 66 | Three broken screens fixed; password reset, OTP delivery, and real payments still missing |
| Testing | 0 | 60 | 49 integration tests with mutation checks; no frontend/E2E; several modules untested |
| Build & deploy | 35 | 75 | Lockfiles, `npm ci`, hardened compose, production config guard, CI defined (not yet run) |
| Code quality | 65 | 72 | App/server split for testability; `no-undef` lint clean; large route files remain (`admin.js` ~2,000 lines) |
| Performance | 60 | 60 | No load test run; known N+1 and unpaginated lists (M-14) |

These scores are judgments grounded in the evidence column, not measurements.

---

## H. Roadmap

**Immediate (before any public traffic):**
1. Choose and integrate a live payment provider, with hosted card fields, signed webhooks, and settlement. Remove the sandbox card pre-fill.
2. Connect an SMS/email provider, then enable OTP in production and build password reset.
3. Generate production secrets and set `CORS_ORIGIN`. Keep the payment service and DB private.
4. Repair existing databases affected by C-4/C-5 (see section J).

**Pre-release:**
- Put the repository under git and run CI.
- Add tests for reports/moderation, KYC, and messages.
- Notify organizers on removal (once wording is decided).
- Paginate `/mine` lists; fix the contact N+1.

**Post-release:**
- Move the rate limiter to Redis before running more than one API instance.
- Add monitoring and alerting on `/health` and 5xx rates.
- Back up Postgres and the `api_uploads` volume.

**Long-term:**
- Upgrade to React Router 7 and Vite 6+.
- Move tokens to httpOnly cookies.
- Split the large route modules.
- Add frontend E2E tests (e.g. Playwright).
- Replace boot-time migrations with versioned migrations.

---

## I. Final decision

**NOT READY FOR PRODUCTION.** The codebase is now in a sound state for a **staging or closed sandbox deployment**. Real-money launch is blocked by the absence of a live payment integration (C-6). Account recovery is blocked by the absence of OTP delivery and password reset (H-5, H-6). Neither can be completed without external providers and business decisions.

---

## J. Deployment & migration notes

1. **Rebuild every image** (`docker compose up --build -d`). Dockerfiles now use `npm ci`, and the lockfiles are committed.
2. **New environment variables** (see `.env.example`):
   - `PAYMENT_SERVICE_API_KEY` (same value for the API and the payment service);
   - `ALLOW_SANDBOX_PAYMENTS` (staging only);
   - `PAYMENT_SERVICE_TIMEOUT_MS`;
   - `API_LOG_RETENTION_DAYS`.

   Compose supplies development defaults.
3. **Behavior changes developers will notice:**
   - Payment-service and DB host ports are bound to `127.0.0.1`.
   - Demo data still seeds in development (`.env` sets `SEED_DEMO_DATA=true`), but never by default in production.
4. **Existing databases.** The removed boot steps already ran on any database started with the old code:
   - USD fundraisers were converted to ETB with goal and raised amounts multiplied by 50, and USD donations relabelled ETB without conversion.
   - Fundraisers without media received demo Unsplash photos and a demo YouTube video.

   These cannot be reverted automatically, because the original currency is no longer recorded. Review affected fundraisers manually: look for `campaign_media` rows pointing at `images.unsplash.com` or the demo YouTube video on non-demo fundraisers. For production data, take a backup first.
5. **Tests:** see README › *Tests*.

---

## K. Files changed

- **Backend (new):** `src/app.js`, `src/config/env.js`, `src/middleware/rateLimit.js`, `src/middleware/securityHeaders.js`, `src/services/maintenance.js`, `test/helpers.js`, `test/{auth,fundraisers,donations,security}.test.js`, `package-lock.json`.
- **Backend (modified):** `src/index.js`, `src/bootstrap.js`, `src/routes/{fundraisers,admin,auth,contact,donations,messages,uploads}.js`, `src/middleware/{upload,requestLogger}.js`, `src/services/paymentClient.js`, `src/utils/media.js`, `package.json`, `Dockerfile`, `.dockerignore`.
- **Payment service:** `src/index.js`, `package.json`, `package-lock.json` (new), `Dockerfile`.
- **Web:** `src/api/client.js`, `src/pages/{CreateFundraiserPage,DonatePage,SignInPage,SignUpPage,SearchPage}.jsx`, `src/utils/safeNextPath.js` (new), `nginx.conf`, `Dockerfile`.
- **Admin web:** `src/api/client.js`, `src/pages/{FundraiserDetailPage,ReportedFundraiserDetailPage,FundraiserVerificationDetailPage}.jsx`, `nginx.conf`, `Dockerfile`, `.dockerignore` (new).
- **Root:** `docker-compose.yml`, `.env.example`, `README.md`, `docs/ARCHITECTURE.md`, `.github/workflows/ci.yml` (new), this report.

No functionality was removed. The only deletions are the two data-rewriting boot statements (C-4) and the unused `cors`/`uuid` dependencies.
