# huluFund

GoFundMe-style crowdfunding platform — **lime green** branded web app with Node API, Postgres, payment service, and a mobile placeholder.

## Stack

- **web** — React + Vite public app (English, Amharic, Afaan Oromoo)
- **admin-web** — separate React + Vite staff console (managers & super admins)
- **backend** — Node.js / Express REST API
- **payment-service** — Stripe-like sandbox (Telebirr / Chapa / CBE Birr later)
- **db** — PostgreSQL 16
- **mobile/** — reserved for a future React Native / Expo app

## Quick start (Docker)

```bash
cp .env.example .env
docker compose up --build -d
```

> Tip: `docker compose up --build` starts **db**, **payments**, **api**, **web**, and **admin-web**. Web builds in-image by default. For a faster web rebuild after `cd web && npm run build`, use `WEB_DOCKERFILE=Dockerfile.prebuilt`.

| App | URL |
|-----|-----|
| Web | http://localhost:5173 |
| Admin | http://localhost:5174 |
| API | http://localhost:4000/health |
| Payments | http://localhost:4001/health |

### Demo accounts

| Email | Password | Notes |
|-------|----------|--------|
| `sara@example.com` | `Password123!` | Organizer, KYC approved, sample fundraisers |
| `dawit@example.com` | `Password123!` | Donor |
| `admin@hulufund.com` | `Password123!` | Super admin (staff console) |
| `manager@hulufund.com` | `Password123!` | Manager (moderation & reviews) |

The API inserts these on start only if they don't exist (it never overwrites changed passwords or KYC). Set `SEED_DEMO_DATA=false` to skip; run `cd backend && npm run seed -- --reset-demo-passwords` to restore the demo passwords.

These passwords are public, so demo data is **never** seeded when `NODE_ENV=production` unless `SEED_DEMO_DATA=true` is set explicitly (which production startup rejects).

## Tests

The API integration tests create a throwaway database per test file on a disposable Postgres — never point them at real data:

```bash
docker run -d --name hulufund-testdb -e POSTGRES_USER=test -e POSTGRES_PASSWORD=test \
  -p 127.0.0.1:5440:5432 --tmpfs /var/lib/postgresql/data postgres:16-alpine
(cd payment-service && npm ci) && cd backend && npm ci && npm test
```

Override the server with `TEST_DATABASE_ADMIN_URL` (default `postgres://test:test@127.0.0.1:5440/postgres`). CI runs the same suite plus both frontend builds (`.github/workflows/ci.yml`).

## Production checklist

The API and payment service refuse to start with `NODE_ENV=production` when the configuration is unsafe:

- `JWT_SECRET` (32+ chars), `PAYMENT_WEBHOOK_SECRET` and `PAYMENT_SERVICE_API_KEY` (24+ chars) must be set and must not be the development values from `.env.example`.
- `CORS_ORIGIN` must list the web and admin origins; the database password must not be the development one.
- The payment service only contains **sandbox** providers that approve test payments. It will not start in production unless `ALLOW_SANDBOX_PAYMENTS=true` — use that for staging only. Accepting real donations requires integrating a live provider first.
- One-time sign-in codes are disabled in production (the API answers 503) until an SMS/email provider is connected; password sign-in works.
- Rate limits are kept in memory per API process. Run a single API instance, or move the limiter to a shared store (e.g. Redis) before scaling out.
- Request logs are purged after `API_LOG_RETENTION_DAYS` (default 90).
- Do not publish the payment-service or database ports; Compose binds them to `127.0.0.1` for local development.

## Primary features (GoFundMe parity)

- Sign up / sign in (name, email, password, phone, locale)
- Create fundraiser wizard (category, beneficiary, story, goal)
- Discover, search, categories, share
- Donate with **platform tip**, anonymous option, card checkout
- Campaign updates & comments
- **KYC** identity verification (trust badge — huluFund does not hold funds, so there are no withdrawals)
- i18n: **en / am / om**

## Local development (without Docker for frontends)

```bash
docker compose up db payment-service api -d
cd web && npm install && npm run dev
# separate terminal — staff console on :5174
cd admin-web && npm install && npm run dev
```

### Admin portal

Separate service from the public web app. Staff sign in at `/signin` on the admin console.

| Role | Capabilities |
|------|----------------|
| **Super admin** | Everything managers can do, plus create/promote/deactivate managers & other super admins |
| **Manager** | Review fundraisers, users, reports, comments, KYC, contact inbox; hide/unhide reported fundraisers & comments |

## Docs

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for schema, relationships, and payment extension points.
