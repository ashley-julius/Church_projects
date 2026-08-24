# ChurchPulse — API Engine (Layer 02)

Express server on WSL. JWT auth against the `users` table, RBAC by role
(admin/shepherd/usher), and the visitor-entry route that generates the
7-day follow-up chain atomically.

## Setup on WSL

Copy these files into `~/Projects/ChurchPulse` (merge into the existing
project — don't overwrite `migrations/` or the existing `.env.local`).

```bash
cd ~/Projects/ChurchPulse
npm install express cors pg bcryptjs jsonwebtoken zod dotenv
```

Add to your existing `.env.local` (keep the DATABASE_URL line you already have):

```bash
echo 'JWT_SECRET='$(openssl rand -hex 32) >> .env.local
echo 'PORT=4000' >> .env.local
```

Run it:

```bash
set -a && source .env.local && set +a
node server.js
```

You should see: `ChurchPulse API → http://localhost:4000`

## Quick test

```bash
# Health check
curl http://localhost:4000/health

# Log in as the seeded admin (phone/password from the seed script)
curl -X POST http://localhost:4000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"phone":"+23280191099","password":"Admin1234!"}'

# Copy the returned token, then create a visitor (triggers the 7-day chain)
curl -X POST http://localhost:4000/api/visitors \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <TOKEN>" \
  -d '{"full_name":"Test Visitor","phone":"+23279000000","source":"walk-in"}'

# Check the generated tasks
curl http://localhost:4000/api/tasks \
  -H "Authorization: Bearer <TOKEN>"
```

## Routes so far

| Method | Path                | Auth              | Purpose |
|--------|---------------------|-------------------|---------|
| GET    | `/health`            | none              | Liveness check |
| POST   | `/api/auth/login`    | none              | Phone + password → JWT |
| POST   | `/api/visitors`      | usher, admin      | Log a visitor, auto-generates 7-day task chain |
| GET    | `/api/visitors`      | admin, shepherd   | List recent visitors |
| GET    | `/api/tasks`         | admin, shepherd   | Shepherd Dashboard query (own tasks, or `?assigned_to=` for admins) |
| PATCH  | `/api/tasks/:id`     | admin, shepherd   | Mark complete/skipped, add notes |
| POST   | `/api/webhooks/whatsapp` | none (provider-called) | Stub — logs only, real logic in Layer 04 |
| POST   | `/api/webhooks/sms`      | none (provider-called) | Stub — logs only, real logic in Layer 04 |

## What's deliberately not built yet

- **Messaging Gateway (Layer 04):** the webhook routes are stubs. No
  outbound WhatsApp/SMS sending yet — that's the next layer.
- **Refresh tokens / logout:** JWTs expire after 12h with no revocation
  list yet. Fine for early piloting, worth revisiting before real use.
- **Rate limiting:** `/api/auth/login` has no throttling yet.
