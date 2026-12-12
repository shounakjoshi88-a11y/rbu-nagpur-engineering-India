# Engineering India — RBU Nagpur

Monorepo for the **Engineering India RBU Nagpur chapter**: a public website, a
mobile-first admin app (also shipped as an Android app), and the secure API +
database that connect them.

Visitors browse a fast static site with **no login**. Chapter admins submit content
from the separate admin app; the Owner approves it; approved content appears on the
website. Everything runs on free tiers (Vercel + Supabase).

## Live deployments

| What | URL | Vercel project | Source root |
|---|---|---|---|
| Public website | https://rbu-nagpur-engineering-india.vercel.app | `rbu-nagpur-engineering-india` | `frontend/web` |
| Admin app (PWA) | https://rbu-nagpur-admin.vercel.app | `rbu-nagpur-admin` | `frontend/admin` |
| API | https://rbu-nagpur-api.vercel.app (`/health` → `{"ok":true,...}`) | `rbu-nagpur-api` | `backend` |
| Database / Auth / Storage | Supabase project `oyqaczokmcryycxbwjia` (`ap-south-1`) | — | `supabase/migrations/` |

> **Known deploy quirk:** Vercel's GitHub auto-builds currently fail with
> `ENOENT: "vite build" exited with 127` because the projects' Root Directory
> settings don't match the monorepo layout. Until those are set to
> `frontend/web`, `frontend/admin`, `backend` in the Vercel dashboards, deploy
> manually from each subfolder:
>
> ```powershell
> cd frontend/web   # or frontend/admin, backend
> npx --yes vercel --prod --yes
> ```

## Architecture

~~~text
Visitor ──► Public website (Vite static build on Vercel CDN)
              │  reads *published* rows directly from Supabase (RLS: published-only)
              │  falls back to built-in static content when the DB is empty / JS is off
              ▼
Admin / Owner ──► Admin PWA or EI Admin Android app
              │  Supabase Auth login → JWT sent to the API
              ▼
              Fastify API (backend/, serverless on Vercel)
              │  forwards the user's JWT to PostgREST — no service-role key anywhere
              │  RBAC (Owner/Admin/User) enforced in API + RLS + DB triggers
              ▼
              Supabase: Postgres · Auth · Storage bucket `content-images`
~~~

Key properties:

- **No service-role key exists** in code or env. Every query runs as the signed-in
  user (or `anon` for public reads) and is constrained by Row Level Security.
- **Publishing is instant, no rebuilds.** Approved content is `status = published`
  in Postgres; the public site reads it live (with a static fallback).
- **Low overhead/egress by design:** static-first public site, explicit column
  lists on every query, public API responses cached (`max-age=60,
  stale-while-revalidate=300`), images compressed client-side before upload.

## Stack

| Layer | Tech |
|---|---|
| Public site | Vite static pages (HTML/CSS/JS), Three.js leaves (lazy, visibility-gated), self-hosted Newsreader / Geist / Noto Serif Devanagari subsets |
| Admin app | Vite + TypeScript PWA, Capacitor 9 Android wrapper (`in.rbu.eiadmin`, "EI Admin", minSdk 26 / Android 8+) |
| Backend | Fastify 5 + TypeScript, `@supabase/supabase-js`, Helmet, CORS, rate-limit (`backend/api/index.ts` is the Vercel serverless entry) |
| Database | Supabase Postgres + Auth + Storage; schema in `supabase/migrations/` (Prisma schema under `backend/prisma/` is reference-only — runtime uses PostgREST) |

## Repository layout

~~~text
backend/            Fastify API
  src/app.ts          app wiring: helmet, rate-limit, CORS, error handler, /health
  src/config/env.ts   env loading (SUPABASE_URL, SUPABASE_ANON_KEY, ADMIN_ORIGIN, ...)
  src/middleware/     authenticate (JWT) + requireRole guards
  src/services/       supabase clients (anon/user-JWT), notify, audit helpers
  src/modules/        public.ts · content.ts (events/posts/team-members CRUD)
                      juniors.ts · approvals.ts · users.ts (invites/roles) ·
                      notifications.ts · audit.ts
  api/index.ts        Vercel serverless entry
frontend/
  web/                public site (see frontend/web/README.md)
  admin/              admin PWA + Android app (src/main.ts is the whole panel)
  shared/             reserved for shared types/client (currently scaffolding)
supabase/migrations/  ordered SQL migrations — source of truth for the live DB
resources/            source PDFs (gitignored; contain personal phone numbers — never publish)
skills/               design skill notes used for the site's visual system
docs/                 design notes / decisions
~~~

## How publishing works

1. **Admin** (in the admin app) creates a draft — event, post, team profile, or a
   junior/candidate registration — and optionally attaches a photo (compressed in
   the browser before upload, see Image pipeline).
2. Admin hits **Submit** → the row enters the approval queue as `pending`
   (`approvals` table) and the Owner gets a notification.
3. **Owner** reviews it in the Approvals tab (with image previews) and approves or
   rejects. Approval is an atomic compare-and-swap in the API, so a double-click
   or race can't double-publish.
4. Approved content flips to `published` and is live on the website immediately.
   For juniors, approval also auto-creates a draft team-member profile.
5. Every step writes to `audit_logs` and `notifications` (bell + badge in the app,
   polled every 30 s).

Rejected/returned items come back to the submitter's **My Submissions**, where they
can edit and resubmit.

### Roles & invites

- **Owner** — approves content, manages accounts/roles/invites, sees the audit log.
- **Admin** — creates and submits content, manages juniors.
- **User** — minimal authenticated role (enforced in API, RLS and DB triggers alike).

The Owner creates accounts via **invite links** (256-bit token, stored SHA-256
hashed, bound to one email, single-use; owner invites expire in 2 days, admin
invites in 7 days). The invitee signs up in the app and accepts — no service-role
key or manual dashboard user creation needed.

## Image pipeline

- Browser compresses before upload: events 1600px WebP (q≈0.82), team photos
  square 800px, plus 480px/240px thumbnails.
- Uploads go straight to Supabase Storage bucket `content-images`
  (5 MB limit, image MIME allowlist, per-folder write policies).
- DB stores full + thumbnail URLs; the website serves responsive `srcset` with a
  bounded client-side upscale/sharpen so compressed images still display crisp.

## Security posture

- JWT forwarded by Fastify to PostgREST; RLS is the real boundary (defense in
  depth: API role guards + DB status-guard triggers on top).
- Invite tokens hashed at rest; email immutable after invite acceptance;
  published rows are frozen against direct edits (must go through the API flow).
- Helmet + strict per-app CSP (`script-src 'self'`, `script-src-attr 'none'`,
  `frame-ancestors 'none'`), CORS restricted to `ADMIN_ORIGIN`.
- Rate limits: global 300/min/IP, invite create 20/min, invite accept 10/min
  (verified locally: 429s fire as expected).
- Authorization headers redacted from logs; 5xx responses never leak internals.
- Storage: size/MIME/folder policies server-side, so a rogue client can't upload
  oversized or cross-folder files.

> **Still to do in the Supabase dashboard:** rotate the Owner's initial temporary
> password (Account tab in the admin app), enable leaked-password protection and
> MFA, and review CAPTCHA/signup hardening. These are dashboard-only toggles.

## Public website notes

Home tells the chapter year as six stories ("Follow the roots") inside the full
13-event archive; About / Events / Team / Contact / Join complete the site.

- **Growing roots timeline:** the central banyan strand of each timeline entry is
  drawn live as you scroll — the stem extends downward, branches sprout in
  sequence, leaves pop in, and an orange growth tip rides the leading edge
  (`src/motion.js` + `.root-svg` in `public/story.css`). Reduced-motion shows
  fully grown roots instantly.
- Ivory/parchment editorial design with an ink banyan illustration over a Nagpur
  scene (two students, bicycle, Deekshabhoomi, terracotta sun), generated by
  seeded code — run `npm run art` in `frontend/web` to regenerate
  (`scripts/illustrate.mjs`). See `frontend/web/README.md` for artwork credits,
  editorial sources, and the standalone `/butterfly/` Three.js experiment
  (deferred loading, pause control, reduced-motion support).
- Events page: timeline/gallery views, search, filters, keyboard-accessible
  detail dialogs, date jump selector with prev/next. Works with JS disabled
  (static stories expanded) and uses live Supabase data when present.

## Admin app & Android app

`frontend/admin/` is one mobile-first panel (login, Submit, My Submissions,
Notifications, Approvals [Owner], Users/Invites [Owner], Audit [Owner], Account
[change password], accept-invite screen). The same build is wrapped with
Capacitor as **EI Admin** (`in.rbu.eiadmin`):

- `minSdkVersion 26` (Android 8.0+); tested end-to-end on Android 9 / API 28.
- Native Camera plugin gallery picker (the WebView file input is unreliable on
  older Android WebViews); uploads are compressed the same way as web.
- Build: set `VITE_API_URL=https://rbu-nagpur-api.vercel.app`, `npm run build`,
  `npx cap sync android`, then build with JDK 21
  (`cd android && ./gradlew assembleDebug`); copy the APK to the repo root as
  `EI-Admin.apk` (gitignored — distributed out-of-band, not committed).

## Local development

Backend:

~~~powershell
cd backend
cp .env.example .env   # set SUPABASE_URL + SUPABASE_ANON_KEY (publishable key),
                       # ADMIN_ORIGIN=http://localhost:5174,...
npm install
npm run dev            # tsx watch src/server.ts (PORT from .env, e.g. 3100)
npm run typecheck
~~~

Public website:

~~~powershell
cd frontend/web
npm ci
npm run dev            # Vite dev server
npm run build          # production build to dist/
npm run art            # regenerate banyan artwork (optional)
~~~

Admin app:

~~~powershell
cd frontend/admin
npm install
$env:VITE_API_URL = "http://localhost:3100"   # your local backend
npm run dev -- --port 5174 --host 127.0.0.1
npm run build          # tsc --noEmit && vite build
~~~

Environment variables: backend — `SUPABASE_URL`, `SUPABASE_ANON_KEY` (publishable
key only, never a service-role key), `ADMIN_ORIGIN` (comma-separated CORS
allowlist), `PORT`, optional `DATABASE_URL`/`DIRECT_URL` for Prisma tooling,
`VERCEL_DEPLOY_HOOK_URL`. Admin — `VITE_API_URL` (required in production builds;
the APK points at `https://rbu-nagpur-api.vercel.app`).

## Database

Supabase free project (`oyqaczokmcryycxbwjia`, `ap-south-1`, $0/mo). Migrations in
`supabase/migrations/`, applied in order:

1. `20261211040000_create_core_schema.sql` — profiles, events, posts, juniors,
   approvals, audit_logs + RLS + triggers
2. `20261211043000_add_team_members_and_write_policies.sql` — team_members + write policies
3. `20261211050000_add_notifications_and_invites.sql` — notifications + invite tokens
4. `20261211060000_add_image_pipeline.sql` — thumbnail columns + `content-images` bucket
5. `20261211070000_security_hardening.sql` — status guards, storage limits/policies, EXECUTE revokes
6. `20261211080000_deep_audit_fixes.sql` — atomic invite accept, email immutability,
   content-freeze guards, least-privilege grants, image-URL checks

Free-tier caveats: the Supabase project pauses after ~1 week without activity
(500 MB DB / 1 GB storage / 5 GB bandwidth), and Vercel serverless functions can
cold-start. Keep-alive pings / a paid tier remove both.

## History

- **2026-12-10** — Architecture decisions approved (Fastify + Supabase, no-login
  public site, Owner-approval publishing).
- **2026-12-11** — System built end-to-end: schema/RLS, API, admin PWA, image
  pipeline; six-agent security audit + remediation; deployed to Vercel; Android
  APK built and tested on a real Android 9 phone (submit → approve → publish).
- **2026-12-12** — PR #1 (Arpit Gupta): banyan scroll-timeline redesign of the
  public site + admin sidebar redesign. PR #2: ivory editorial recompose —
  generated ink-banyan artwork, self-hosted Newsreader/Geist, shared Vite
  shell nav/footer, deferred Three.js leaves. Then: roots upgraded from a
  fade-reveal to a scroll-driven draw-on "growing" animation.

## Contributors

- **Shounak Joshi** (`@shounakjoshi88-a11y`) — owner; architecture, backend,
  database, security, deployments, Android app.
- **Arpit Gupta** (`@guptajiengineer`) — frontend redesigns (PRs #1–#2): banyan
  storytelling, illustrated hero, editorial typography system.

## Roadmap / known next steps

- Admin mobile-app UX polish pass + backend hardening/optimization pass.
- Supabase dashboard: rotate Owner temp password, leaked-password protection, MFA.
- Fix Vercel Root Directory settings so GitHub auto-deploys work again.
- Break-glass second owner, uptime monitoring, and backups.

No open-source license file yet — chapter project, all rights reserved by the
chapter. Personal data in `resources/` (phone numbers in roster PDFs) is
gitignored and must never be published.
