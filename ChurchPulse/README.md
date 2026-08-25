# ChurchPulse

Visitor retention infrastructure for churches. ChurchPulse makes sure no
first-time guest is forgotten: an usher logs them in seconds during
service, a 7-day follow-up plan generates automatically, and a shepherd
works that plan — call, message, visit — until the guest feels truly
welcomed.

Built for low-bandwidth, low-cost deployment. No heavy frameworks, no
per-seat SaaS fees, runs comfortably on a single small server.

---

## Table of contents

- [The problem this solves](#the-problem-this-solves)
- [Architecture](#architecture)
- [Tech stack](#tech-stack)
- [Project structure](#project-structure)
- [Roles](#roles)
- [Local setup](#local-setup)
- [Environment variables](#environment-variables)
- [Running the project](#running-the-project)
- [API reference](#api-reference)
- [Client apps](#client-apps)
- [The 7-day follow-up chain](#the-7-day-follow-up-chain)
- [Deployment](#deployment)
- [Current status & known gaps](#current-status--known-gaps)

---

## The problem this solves

Most first-time church visitors — commonly estimated around 70% — never
return, largely because no one follows up with them personally.
ChurchPulse closes that gap by making follow-up automatic to *start*
but always personal to *finish*: the system builds the task list, a
real person carries it out.

## Architecture

Four layers, matching the original system design:

1. **Client Layer** — three purpose-built web tools (no app-store
   install needed): Usher Mode, Shepherd Dashboard, Admin Console.
2. **API Engine** — Express server handling auth, business logic
   (the 7-day chain), and role-based access control.
3. **Database Layer** — PostgreSQL. Four tables: `users`, `visitors`,
   `tasks`, `messages`.
4. **Messaging Gateway** — a separate worker process that sends
   automated WhatsApp/SMS messages, decoupled from the API server so
   messaging delays or outages never block visitor entry or task
   tracking.

```
Usher Mode ──┐
Shepherd  ───┼──► API Engine ──► PostgreSQL
Admin     ───┘         │
                        ▼
                 Messaging Gateway (worker.js)
                        │
                 WhatsApp / SMS providers
```

## Tech stack

| Layer | Technology |
|---|---|
| Client | Vanilla HTML/CSS/JS (no build step), served statically |
| API | Node.js + Express |
| Database | PostgreSQL (raw SQL, no ORM) |
| Auth | JWT + bcrypt |
| Messaging | WhatsApp Business Cloud API (Meta) + Africa's Talking (SMS fallback) |
| Validation | Zod |

No ORM by design — direct SQL control, one less abstraction layer to
fight, and easy to read for a small, single-developer codebase.

## Project structure

```
ChurchPulse/
├── migrations/                  # Numbered SQL migrations, run in order
│   ├── 001_extensions_and_enums.sql
│   ├── 002_users.sql
│   ├── 003_visitors.sql
│   ├── 004_tasks.sql
│   ├── 005_messages.sql
│   └── 006_messages_provider_id.sql
├── scripts/
│   └── seed-admin.ts            # One-time first-admin seed script
├── config/
│   └── db.js                    # Shared Postgres connection pool
├── middleware/
│   └── auth.js                  # JWT verification + role-based access control
├── utils/
│   └── taskChain.js             # 7-day follow-up chain generator (pure function)
├── lib/
│   └── messaging/
│       ├── index.js             # Orchestrator: WhatsApp → SMS → queued fallback
│       ├── whatsapp.js          # Meta Cloud API adapter
│       ├── sms.js                # Africa's Talking adapter
│       ├── console.js           # Dry-run adapter (default, no credentials needed)
│       └── templates.js         # Message wording per task type
├── routes/
│   ├── auth.js                  # POST /api/auth/login
│   ├── visitors.js              # Visitor entry + shepherd assignment
│   ├── tasks.js                 # Shepherd Dashboard queries + updates
│   ├── users.js                 # Staff management (Admin Console backend)
│   └── webhooks.js              # WhatsApp/SMS delivery receipts (partial — see Known Gaps)
├── public/
│   ├── usher-mode.html          # Client Layer — visitor entry
│   ├── shepherd-dashboard.html  # Client Layer — follow-up queue
│   └── admin-console.html       # Client Layer — staff & assignment management
├── server.js                    # API Engine entry point
├── worker.js                    # Messaging Gateway entry point (separate process)
├── package.json
└── .env.local                   # Not committed — see Environment variables
```

## Roles

| Role | Can do |
|---|---|
| **usher** | Log new visitors |
| **shepherd** | View and update their own assigned follow-up tasks |
| **admin** | Everything — manage staff, assign shepherds, view all visitors/tasks |

Login is phone-number based across the whole system — no separate
usernames, no email requirement, matching how church staff actually
communicate.

## Local setup

### Prerequisites

- Node.js (v18+, native `fetch` required for the messaging adapters)
- PostgreSQL running locally (developed against WSL Ubuntu + Postgres)
- `psql` CLI access

### 1. Database

```bash
sudo -u postgres createdb churchpulse

for f in migrations/0*.sql; do
  sudo -u postgres psql -d churchpulse -f "$f"
done
```

Create an app-level Postgres role (don't run the app as the `postgres`
superuser):

```bash
sudo -u postgres psql -c "CREATE ROLE app_user WITH LOGIN PASSWORD 'yourpassword';"
sudo -u postgres psql -d churchpulse -c "GRANT ALL PRIVILEGES ON DATABASE churchpulse TO app_user;"
sudo -u postgres psql -d churchpulse -c "GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO app_user;"
sudo -u postgres psql -d churchpulse -c "GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO app_user;"
```

**Note:** if a password contains special characters (e.g. `@`), percent-encode
it in the connection string (`@` → `%40`) — see [Environment variables](#environment-variables).

### 2. Install dependencies

```bash
npm install
```

### 3. Environment variables

Copy `.env.example` to `.env.local` and fill in real values (see table below).

### 4. Seed the first admin

```bash
set -a && source .env.local && set +a
npx tsx scripts/seed-admin.ts
```

This creates one admin account directly via script — every other staff
account after this is created through the Admin Console, no terminal
required.

## Environment variables

| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | Yes | Postgres connection string, e.g. `postgresql://app_user:pass@localhost:5432/churchpulse` |
| `JWT_SECRET` | Yes | Random secret for signing auth tokens. Generate with `openssl rand -hex 32` |
| `PORT` | No (default `4000`) | Port the API server listens on |
| `CHURCH_NAME` | No (default `"our church"`) | Used in automated message templates |
| `MESSAGING_MODE` | No (default `console`) | `console` = dry-run/testing, logs instead of sending. `live` = actually sends via WhatsApp/SMS |
| `WHATSAPP_TOKEN` | Only if `MESSAGING_MODE=live` | Meta WhatsApp Business Cloud API token |
| `WHATSAPP_PHONE_NUMBER_ID` | Only if `MESSAGING_MODE=live` | Meta WhatsApp phone number ID |
| `AT_API_KEY` | Only if `MESSAGING_MODE=live` | Africa's Talking API key (SMS fallback) |
| `AT_USERNAME` | Only if `MESSAGING_MODE=live` | Africa's Talking account username |
| `AT_SENDER_ID` | No | Registered SMS sender name/short code, if you have one |
| `WORKER_POLL_INTERVAL_MS` | No (default `60000`) | How often the worker checks for due message tasks |

## Running the project

Two processes run independently and both need to be up:

```bash
# Terminal 1 — the API + client apps
set -a && source .env.local && set +a
node server.js

# Terminal 2 — the messaging worker
set -a && source .env.local && set +a
node worker.js
```

Once running, open in a browser:
- `http://localhost:4000/usher-mode.html`
- `http://localhost:4000/shepherd-dashboard.html`
- `http://localhost:4000/admin-console.html`

All three are served by the same Express server (`express.static`), so
they work identically whether local or deployed — no URLs to edit.

## API reference

All routes except `/health`, `/api/auth/login`, and the webhook
endpoints require `Authorization: Bearer <token>`.

| Method | Path | Role | Purpose |
|---|---|---|---|
| GET | `/health` | none | Liveness check |
| POST | `/api/auth/login` | none | Phone + password → JWT |
| POST | `/api/visitors` | usher, admin | Log a visitor; auto-generates the 7-day task chain |
| GET | `/api/visitors` | admin, shepherd | List recent visitors (shepherds see only their own) |
| PATCH | `/api/visitors/:id` | admin | Assign/reassign a shepherd; also reassigns pending tasks |
| GET | `/api/tasks` | admin, shepherd | List tasks (shepherds see only their own; supports `?status=`) |
| PATCH | `/api/tasks/:id` | admin, shepherd | Mark a task completed/skipped, add notes |
| POST | `/api/users` | admin | Create a staff member; returns a one-time temporary password |
| GET | `/api/users` | admin | List all staff |
| PATCH | `/api/users/:id` | admin | Edit name/role, deactivate/reactivate |
| POST | `/api/webhooks/whatsapp` | none (provider-called) | Delivery receipts / inbound replies — **stub, see gaps below** |
| POST | `/api/webhooks/sms` | none (provider-called) | Same as above, SMS provider |

## Client apps

| App | File | Used by | Purpose |
|---|---|---|---|
| Usher Mode | `usher-mode.html` | Ushers | Fast visitor entry during live service — name, phone, source, one tap |
| Shepherd Dashboard | `shepherd-dashboard.html` | Shepherds | Follow-up queue grouped Overdue/Today/Upcoming, one-tap complete/skip |
| Admin Console | `admin-console.html` | Admins | Add/deactivate staff, assign shepherds to visitors |

All three share one visual design system (navy/gold) and are built as
single self-contained HTML files — no build step, no framework,
low-bandwidth by design.

## The 7-day follow-up chain

Generated automatically the moment a visitor is logged:

| Day | Task type | Nature |
|---|---|---|
| 0 | `welcome_whatsapp` | Automated message |
| 1 | `welcome_call` | Human action (shepherd calls) |
| 3 | `checkin_message` | Automated message |
| 5 | `personal_visit` | Human action (shepherd visits) |
| 7 | `invite_followup` | Automated message |

The Messaging Gateway worker only touches the automated message tasks —
it sends the message and marks the task complete on success. The two
human-action tasks always stay pending until a shepherd completes them
manually from the dashboard.

## Deployment

Recommended: **Railway** (or a similar PaaS) — one Node service +
managed Postgres, git-push deployment, automatic HTTPS, no server
maintenance. A small single-church deployment typically runs $5–12/month.

High-level steps:

1. Push this repo to GitHub
2. Create a Railway project, add a PostgreSQL service
3. Add a service from the GitHub repo (Railway auto-detects Node, runs `npm start`)
4. Set `JWT_SECRET` and other env vars in Railway's dashboard — `DATABASE_URL`
   is provided automatically once Postgres is linked
5. Run the migration files against Railway's Postgres connection string
   (same `psql` commands as local setup, pointed at the remote host)
6. Re-run `scripts/seed-admin.ts` against the production database
7. Deploy the worker (`worker.js`) as a second Railway service in the
   same project, sharing the same `DATABASE_URL`
8. Bookmark the deployed URLs (e.g. `https://your-app.up.railway.app/usher-mode.html`)
   on the actual devices staff will use

Because the client HTML files use same-origin relative API paths, no
URL editing is needed between local and deployed environments.

## Current status & known gaps

**Built and tested end-to-end:**
- Database schema, all migrations
- Auth, RBAC, visitor entry + 7-day chain generation
- Usher Mode, Shepherd Dashboard, Admin Console — all live-tested
- Messaging Gateway worker with console (dry-run) mode

**Not yet complete:**
- **Webhook routes are stubs.** `POST /api/webhooks/whatsapp` and
  `/sms` currently just log the payload and return 200. They don't yet
  parse delivery receipts or update `messages.status`, and don't
  handle inbound replies. The `provider_message_id` column exists on
  `messages` specifically to support this once built.
- **Live messaging is unverified.** The WhatsApp and SMS adapters are
  written against each provider's documented API but haven't been
  tested against real credentials — `MESSAGING_MODE=live` needs a
  Meta Business account (WhatsApp Business API approval) and an
  Africa's Talking account before it can be used for real.
- **No retry backoff.** A failed message send just waits for the next
  worker poll cycle — no exponential backoff or max-retry limit yet.
- **No refresh tokens.** JWTs expire after 12h with no revocation
  list. Fine for early piloting.
- **No rate limiting** on `/api/auth/login`.
- **Single-tenant only.** One church per deployment — see inline
  comments in `migrations/README.md`-equivalent notes for how the
  schema-per-tenant pattern could extend this later.
