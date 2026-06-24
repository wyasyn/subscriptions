# Subscription Tracker API

A secure, modular, multi-tenant backend for tracking personal vendor subscriptions
(domains, Claude, OpenAI, streaming, etc.) — cost, billing cycle, renewals, usage —
with dashboard analytics and a single AI assistant endpoint that can both answer
questions and take actions on your data.

Built with **NestJS + Prisma + PostgreSQL**, JWT auth with per-user tenant isolation,
live multi-currency normalization, email + in-app notifications, scheduled cron jobs,
and an AI agent powered by the **Vercel AI Gateway** (Claude by default).

## Stack

- **NestJS 11** — modular controllers / services / guards / DI
- **Prisma 6 + PostgreSQL 17** — type-safe data access, `Decimal` money
- **JWT** (access + rotating refresh, argon2 hashing) — tenant isolation by `userId`
- **AI SDK v6 + Vercel AI Gateway** — single `/assistant` endpoint with a tool registry
- **Resend** — email channel (in-app notifications also persisted)
- **@nestjs/schedule** — daily/weekly cron jobs
- Security: helmet, CORS allowlist, throttler rate limiting, global validation pipe

## Quick start

```bash
cp .env.example .env          # fill in secrets (see below)
npm install
npm run db:up                 # start PostgreSQL (docker compose)
npm run prisma:migrate        # apply migrations
npm run prisma:seed           # system categories + vendor catalog (logos)
npm run start:dev             # http://localhost:3000/api/v1  ·  Swagger: /docs
```

### Required environment variables

| Var | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string |
| `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` | token signing secrets |
| `AI_GATEWAY_API_KEY` | Vercel AI Gateway key (for `/assistant`) |
| `AI_MODEL` | gateway model id, e.g. `anthropic/claude-sonnet-4.6` |
| `RESEND_API_KEY` | optional; enables outbound email |
| `FX_API_URL` | exchange-rate provider (default: open.er-api.com) |

## API surface (prefix `/api/v1`)

- **Auth** — `POST /auth/register · /auth/login · /auth/refresh · /auth/logout`, `GET /auth/me`
- **Users** — `GET/PATCH /users/me`, `PATCH /users/me/settings` (base currency, timezone, notification prefs)
- **Subscriptions** — full CRUD, `PATCH /:id/status`, `POST /:id/touch` (usage), `GET /:id/payments`
- **Vendors / Categories** — `GET /vendors`, `GET /vendors/:id/alternatives`, `GET/POST /categories`
- **Dashboard** — `summary`, `spend-by-category`, `spend-trend`, `upcoming-renewals`, `spending-ranking`, `unused`
- **Notifications** — `GET /notifications`, `PATCH /:id/read`, `PATCH /read-all`
- **Assistant** — `POST /assistant` (one endpoint, does everything), `GET /assistant/conversations/:id`
- **Dev** — `POST /dev/scheduler/{fx,renewals,unused,weekly-summary}` (development only)

## Architecture

```
src/
  config/        env validation (zod)
  common/        guards, decorators, filters, interceptors, billing utils
  prisma/        PrismaModule + PrismaService
  modules/
    auth/        users/      categories/   vendors/
    subscriptions/  currency/  dashboard/  notifications/
    scheduler/   assistant/
```

Every domain module is self-contained (`*.module/controller/service`, `dto/`). All
queries are scoped by the authenticated `userId` at the service layer. The AI
assistant's tools delegate to these same services, so there is no duplicated logic.

## Scheduled jobs

- **Daily** — refresh FX rates; advance due auto-renew subscriptions + record payments;
  emit renewal reminders (respecting `reminderDaysBefore`); flag unused subscriptions.
- **Weekly** — per-user spend summary.

## Verification

See the live smoke flow: register → create subscriptions in mixed currencies/cycles →
`GET /dashboard/summary` (normalized totals) → `POST /assistant` ("how much do I spend
monthly and what renews soon?") returns a grounded answer using tools. Dev cron
endpoints let you trigger jobs on demand.
