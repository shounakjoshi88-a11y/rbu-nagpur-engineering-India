# RBU Nagpur Engineering — India

Monorepo for the RBU Nagpur engineering website: a public site, a mobile-first admin app, and the secure API that connects them.

## Decisions (approved 2026-12-10)

- Backend: Fastify + TypeScript + PostgreSQL (Prisma), with JWT auth, RBAC (Owner / Admin / Normal User), an approval queue and an audit log.
- Frontend: React + Vite. `web/` is the public site, built to static files and served from a CDN; `admin/` is an installable mobile-first PWA.
- Publishing flow: Admin writes a post → status `pending` → Owner approves → published content triggers a static rebuild of `web/`. Public visitors never hit the backend, keeping overhead and egress low.

## Layout

~~~text
backend/     API, database schema, auth/RBAC, approval workflow
frontend/
  web/       public static website (CDN-served)
  admin/     mobile-first admin PWA (events, juniors, approvals)
  shared/    shared types and API client
docs/        design notes and decisions
.github/     CI and deploy workflows
~~~

`frontend/web/` is the public site (Tree theme; Events and Team pages also render live published content from Supabase when present, falling back to built-in content). `backend/` is a Fastify API on Supabase Postgres/Auth (JWT forwarding + RLS, RBAC Owner/Admin/User, approval queue, audit log). `frontend/admin/` is the admin panel PWA: admins submit events, team profiles and candidate (junior) registrations; the Owner approves/rejects; approved content publishes to the website. Database migrations live in `supabase/migrations/`.
