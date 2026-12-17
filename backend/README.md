# Backend

Fastify 5 + TypeScript API for the Engineering India RBU Nagpur site, backed by Supabase
(PostgreSQL, Auth, Storage). It validates requests, guards roles, forwards the caller's Supabase
JWT to PostgREST so Row Level Security applies, writes audit entries, creates notifications and
sends FCM pushes. It never uses a service-role key.

Deployed as a Vercel serverless function at `https://rbu-nagpur-api.vercel.app`. Full reference:
[docs/api.md](../docs/api.md), [docs/authentication.md](../docs/authentication.md),
[docs/database.md](../docs/database.md).

## Commands

```powershell
npm ci
Copy-Item .env.example .env   # set SUPABASE_URL, SUPABASE_ANON_KEY, ADMIN_ORIGIN, optional FCM_SERVICE_ACCOUNT
npm run dev                   # tsx watch src/server.ts
npm run typecheck             # tsc --noEmit
npm run build                 # tsc -p tsconfig.json
npm start                     # tsx src/server.ts
```

## Layout

- `api/index.ts` - Vercel serverless entrypoint, re-exports the default handler from `src/app.ts`
- `src/app.ts` - Fastify setup (Helmet, CORS, rate limit, body limit, error mapping), route
  registration and the default serverless handler
- `src/server.ts` - local HTTP listener using the same `buildApp()`
- `src/config/env.ts` - environment loading and defaults
- `src/middleware/auth.ts` - JWT verification with `auth.getUser(token)`, strict `@rbunagpur.in`
  domain check, `api_identity()` RPC check for allowed and not banned, role guards (`staffOnly`,
  `ownerOnly`)
- `src/modules/` - route slices: `public.ts`, `content/` (events, posts, team members),
  `juniors.ts`, `approvals/`, `users/` (profile, account admin, invites), `auth/` (invite
  acceptance), `audit.ts`, `notifications.ts`, `devices.ts`
- `src/services/supabase.ts` - anon and user-scoped Supabase clients
- `src/services/notify.ts` - inserts notification rows and triggers push fan-out
- `src/services/push.ts` - FCM HTTP v1 sender using `FCM_SERVICE_ACCOUNT`
- `src/services/audit.ts` - best-effort audit log writes
- `src/services/publish.ts` - optional `VERCEL_DEPLOY_HOOK_URL` call after approval
- `src/utils/http.ts` - error helpers, validation helpers, slugify, database error mapping

## Roles

- **Owner** - full access. Approves or rejects submissions, publishes directly, manages roles,
  invites and bans, deletes content, reads audit logs.
- **Admin** - submits events, team profiles and candidates; tracks and resubmits own items; reads
  own notifications.
- **User** - signed-in `@rbunagpur.in` account without an admin grant. No staff access.

Public routes use the anon Supabase client and return published rows only.

## Environment variables

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `SUPABASE_URL` | Yes | none | Supabase project URL |
| `SUPABASE_ANON_KEY` | Yes | none | Publishable/anon key |
| `ADMIN_ORIGIN` | No | `http://localhost:5174,http://localhost,https://localhost` | Comma-separated CORS allowlist |
| `PORT` | No | `3000` | Local port |
| `HOST` | No | `0.0.0.0` | Local bind host |
| `NODE_ENV` | No | `development` | Environment name |
| `TRUST_PROXY` | No | `false` | Set `true` on Vercel for correct client IPs |
| `FCM_SERVICE_ACCOUNT` | No | empty | Firebase service-account JSON for FCM HTTP v1. Empty disables push |
| `VERCEL_DEPLOY_HOOK_URL` | No | empty | Optional deploy hook called after approval |
| `DATABASE_URL`, `DIRECT_URL` | No | none | SQL tooling only; not used at runtime |

Never add a service-role key to this service or to any environment file.

## Database

The schema source of truth is `../supabase/migrations/` (8 migrations applied to project
`oyqaczokmcryycxbwjia`). Prisma is not used at runtime; the API talks to PostgREST through
`@supabase/supabase-js`.
