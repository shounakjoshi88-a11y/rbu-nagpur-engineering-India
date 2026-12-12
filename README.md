<p align="center">
  <img src="frontend/web/public/media/chapter.webp" alt="Engineering India" height="72" />
  &nbsp;&nbsp;&nbsp;
  <img src="frontend/web/public/media/university.webp" alt="Ramdeobaba University, Nagpur" height="64" />
</p>

<h1 align="center">Engineering India, RBU Nagpur</h1>

<p align="center">
  <strong>Think nationally. Act locally.</strong><br/>
  The official website, admin system and Android app of the Engineering India chapter at<br/>
  Ramdeobaba University (RBU), Nagpur: students taking engineering beyond campus into<br/>
  Nagpur's schools and neighbourhoods.
</p>

<p align="center">
  <a href="https://rbu-nagpur-engineering-india.vercel.app"><img src="https://img.shields.io/badge/Website-Live-2ea44f?style=for-the-badge" alt="Website live" /></a>
  <a href="https://rbu-nagpur-admin.vercel.app"><img src="https://img.shields.io/badge/Admin_App-Live-2563eb?style=for-the-badge" alt="Admin app live" /></a>
  <a href="https://rbu-nagpur-api.vercel.app/health"><img src="https://img.shields.io/badge/API-Healthy-brightgreen?style=for-the-badge" alt="API health" /></a>
  <img src="https://img.shields.io/badge/Cost-%240/month%20free%20tier-f59e0b?style=for-the-badge" alt="Runs on free tiers" />
</p>

<p align="center">
  <img src="https://img.shields.io/github/contributors/shounakjoshi88-a11y/rbu-nagpur-engineering-India?style=flat-square" alt="Contributors" />
  <img src="https://img.shields.io/github/last-commit/shounakjoshi88-a11y/rbu-nagpur-engineering-India?style=flat-square" alt="Last commit" />
  <img src="https://img.shields.io/github/repo-size/shounakjoshi88-a11y/rbu-nagpur-engineering-India?style=flat-square" alt="Repo size" />
  <img src="https://img.shields.io/github/languages/top/shounakjoshi88-a11y/rbu-nagpur-engineering-India?style=flat-square" alt="Top language" />
</p>

---

## Contents

- [Live deployments](#live-deployments)
- [System architecture](#system-architecture)
- [How publishing works](#how-publishing-works)
- [Tech stack & languages](#tech-stack--languages)
- [Team](#team)
- [Repository layout](#repository-layout)
- [Security posture](#security-posture)
- [Image pipeline](#image-pipeline)
- [Local development](#local-development)
- [Database](#database)
- [Android app](#android-app)
- [Deployment notes](#deployment-notes)
- [History](#history)
- [Roadmap](#roadmap)

Visitors browse a fast static site with **no login**. Chapter admins submit content
from the separate admin app; the Owner approves it; approved content appears on the
website instantly. Everything runs on free tiers (Vercel + Supabase).

## Live deployments

| What | URL | Vercel project | Source root |
|---|---|---|---|
| Public website | https://rbu-nagpur-engineering-india.vercel.app | `rbu-nagpur-engineering-india` | `frontend/web` |
| Admin app (PWA) | https://rbu-nagpur-admin.vercel.app | `rbu-nagpur-admin` | `frontend/admin` |
| API | https://rbu-nagpur-api.vercel.app (`/health` → `{"ok":true,...}`) | `rbu-nagpur-api` | `backend` |
| Database / Auth / Storage | Supabase project `oyqaczokmcryycxbwjia` (`ap-south-1`) | - | `supabase/migrations/` |

## System architecture

```mermaid
flowchart LR
    V["Visitors<br/>(no login)"] --> W["Public website<br/>Vite static build<br/>Vercel CDN"]
    W -->|"published rows only (RLS)"| DB[("Supabase Postgres")]
    W -->|"photos"| ST[("Storage<br/>content-images")]
    subgraph ADM["Admin side"]
        PWA["Admin PWA<br/>(mobile-first)"]
        APK["EI Admin<br/>Android app"]
    end
    PWA --> API["Fastify API<br/>Vercel serverless<br/>JWT forward + RBAC"]
    APK --> API
    API --> DB
    API --> ST
    AUTH["Supabase Auth<br/>email + password"] -.->|"JWT"| API
```

Key properties:

- **No service-role key exists** in code or env. Every query runs as the signed-in
  user (or `anon` for public reads) and is constrained by Row Level Security.
- **Publishing is instant, no rebuilds.** Approved content is `status = published`
  in Postgres; the public site reads it live (with a static fallback).
- **Low overhead/egress by design:** static-first public site, explicit column
  lists on every query, public API responses cached (`max-age=60,
  stale-while-revalidate=300`), images compressed client-side before upload.

### Publishing workflow

```mermaid
flowchart TD
    A["Admin creates draft<br/>event / post / team profile / junior"] --> B["Submit for approval"]
    B --> C[("Row + approval<br/>status = pending")]
    C --> D{"Owner reviews<br/>in Approvals tab"}
    D -->|"Approve"| E["status = published<br/>(atomic compare-and-swap)"]
    D -->|"Reject"| F["Back to My Submissions<br/>edit + resubmit"]
    E --> G["Live on website instantly"]
    A -. "junior approved" .-> H["Draft team profile<br/>auto-created"]
    E -.-> N["Notifications + audit log<br/>at every step"]
    F -.-> N
```

### Data model

```mermaid
erDiagram
    PROFILES ||--o{ EVENTS : creates
    PROFILES ||--o{ POSTS : creates
    PROFILES ||--o{ TEAM_MEMBERS : creates
    PROFILES ||--o{ JUNIORS : registers
    PROFILES ||--o{ APPROVALS : submits
    PROFILES ||--o{ NOTIFICATIONS : receives
    PROFILES ||--o| INVITES : "accepted via"
    PROFILES ||--o{ AUDIT_LOGS : "actor in"
    APPROVALS }o--|| EVENTS : "subject (event)"
    APPROVALS }o--|| TEAM_MEMBERS : "subject (member)"
    APPROVALS }o--|| JUNIORS : "subject (junior)"
```

### Roles & invites

- **Owner:** approves content, manages accounts/roles/invites, sees the audit log.
- **Admin:** creates and submits content, manages juniors.
- **User:** minimal authenticated role (enforced in API, RLS and DB triggers alike).

The Owner creates accounts via **invite links** (256-bit token, stored SHA-256
hashed, bound to one email, single-use; owner invites expire in 2 days, admin
invites in 7 days). The invitee signs up in the app and accepts, with no service-role
key or manual dashboard user creation needed.

## Tech stack & languages

### Languages

<p>
  <img src="https://cdn.jsdelivr.net/gh/devicons/devicon/icons/typescript/typescript-original.svg" width="40" height="40" alt="TypeScript" title="TypeScript: admin app, backend, tooling" />
  <img src="https://cdn.jsdelivr.net/gh/devicons/devicon/icons/javascript/javascript-original.svg" width="40" height="40" alt="JavaScript" title="JavaScript: public site behaviour and motion" />
  <img src="https://cdn.jsdelivr.net/gh/devicons/devicon/icons/html5/html5-original.svg" width="40" height="40" alt="HTML5" title="HTML5: public site pages" />
  <img src="https://cdn.jsdelivr.net/gh/devicons/devicon/icons/css3/css3-original.svg" width="40" height="40" alt="CSS3" title="CSS3: site and admin styling" />
  <img src="https://cdn.jsdelivr.net/gh/devicons/devicon/icons/postgresql/postgresql-original.svg" width="40" height="40" alt="SQL (PostgreSQL)" title="SQL: schema, RLS policies and triggers" />
  <img src="https://cdn.jsdelivr.net/gh/devicons/devicon/icons/java/java-original.svg" width="40" height="40" alt="Java" title="Java: generated Android shell (Capacitor)" />
</p>

| Language | Used for |
|---|---|
| **TypeScript** | Admin app (`frontend/admin/src`), Fastify backend (`backend/src`), Vite config and the shared site shell generator |
| **JavaScript** | Public site interactivity: timeline motion with growing roots (`src/motion.js`), dynamic Supabase feeds, mobile navigation, Three.js leaf effect (`src/wind.js`) |
| **HTML5** | The six public pages (Home, About, Events, Team, Contact, Join) plus the `/butterfly/` experiment |
| **CSS3** | Editorial design system (`site.css`, `story.css`), admin app styles, generated-art presentation |
| **SQL** | Postgres schema, Row Level Security policies, status-guard triggers, storage policies (`supabase/migrations/`) |
| **Java** | Generated Capacitor Android shell under `frontend/admin/android/` (app logic itself is web TypeScript) |

### Stack

| Layer | Technology | Role in this repo |
|---|---|---|
| <img src="https://cdn.jsdelivr.net/gh/devicons/devicon/icons/vite/vite-original.svg" width="28" height="28" alt="Vite" /> | **Vite 8** | Builds the public site and the admin PWA; renders the shared header/footer shell into every page at build time |
| <picture><source media="(prefers-color-scheme: dark)" srcset="https://cdn.simpleicons.org/threedotjs/ffffff" /><img src="https://cdn.jsdelivr.net/gh/devicons/devicon/icons/threejs/threejs-original.svg" width="28" height="28" alt="Three.js" /></picture> | **Three.js** | Deferred falling-leaves effect in the hero and the `/butterfly/` studio; it loads only when visible, stops when paused/offscreen/hidden |
| <img src="https://cdn.jsdelivr.net/gh/devicons/devicon/icons/fastify/fastify-original.svg" width="28" height="28" alt="Fastify" /> | **Fastify 5 + TypeScript** | API: JWT auth forwarding, RBAC guards, approval queue, invites, notifications, audit log |
| <img src="https://cdn.jsdelivr.net/gh/devicons/devicon/icons/supabase/supabase-original.svg" width="28" height="28" alt="Supabase" /> | **Supabase** | Postgres database, Auth, and Storage, accessed via `@supabase/supabase-js`, never with a service-role key |
| <img src="https://cdn.jsdelivr.net/gh/devicons/devicon/icons/postgresql/postgresql-original.svg" width="28" height="28" alt="PostgreSQL" /> | **PostgreSQL** | Content, approvals, juniors, invites, notifications, audit logs, protected by RLS + triggers |
| <img src="https://cdn.jsdelivr.net/gh/devicons/devicon/icons/capacitor/capacitor-original.svg" width="28" height="28" alt="Capacitor" /> | **Capacitor 9** | Wraps the admin PWA as the **EI Admin** Android app (`in.rbu.eiadmin`, minSdk 26) with a native gallery picker |
| <img src="https://cdn.jsdelivr.net/gh/devicons/devicon/icons/android/android-original.svg" width="28" height="28" alt="Android" /> | **Android** | Runs on Android 8.0+ (tested end-to-end on Android 9 / API 28, older WebViews included) |
| <img src="https://cdn.jsdelivr.net/gh/devicons/devicon/icons/nodejs/nodejs-original.svg" width="28" height="28" alt="Node.js" /> | **Node.js** | Backend runtime locally (`tsx watch src/server.ts`) and artwork generation (`npm run art`) |
| <picture><source media="(prefers-color-scheme: dark)" srcset="https://cdn.simpleicons.org/vercel/ffffff" /><img src="https://cdn.jsdelivr.net/gh/devicons/devicon/icons/vercel/vercel-original.svg" width="28" height="28" alt="Vercel" /></picture> | **Vercel** | Hosting for all three apps (CDN static site, PWA, serverless API) on free tiers |
| <picture><source media="(prefers-color-scheme: dark)" srcset="https://cdn.simpleicons.org/github/ffffff" /><img src="https://cdn.jsdelivr.net/gh/devicons/devicon/icons/github/github-original.svg" width="28" height="28" alt="GitHub" /></picture> | **GitHub** | Repository, PR-based collaboration, Pages history |
| <img src="https://cdn.jsdelivr.net/gh/devicons/devicon/icons/npm/npm-original.svg" width="28" height="28" alt="npm" /> | **npm** | Package management; each app installs/builds independently |
| <picture><source media="(prefers-color-scheme: dark)" srcset="https://cdn.simpleicons.org/prisma/ffffff" /><img src="https://cdn.jsdelivr.net/gh/devicons/devicon/icons/prisma/prisma-original.svg" width="28" height="28" alt="Prisma" /></picture> | **Prisma** | Schema reference under `backend/prisma/` (runtime uses PostgREST via supabase-js) |

## Team

Engineering India is a national student network (founded 2010; eight colleges,
350+ coordinators). This is the **RBU Nagpur chapter** team. The public-facing
roster with photos and flip cards lives on the [Team page](https://rbu-nagpur-engineering-india.vercel.app/team.html).

### Faculty Coordinator

| | | |
|---|---|---|
| <img src="frontend/web/public/media/team/butoliya-sir.webp" width="88" alt="Dr. Suraj Butoliya" /> | **Dr. Suraj Butoliya** | Faculty Coordinator, shown separately from the student roster on the website |

### Core committee

| Photo | Name | Role |
|---|---|---|
| <img src="frontend/web/public/media/team/saidhiraj.webp" width="72" alt="Saidhiraj Kadwajiwar" /> | **Saidhiraj Kadwajiwar** | President |
| <img src="frontend/web/public/media/team/vaishnavi-bobade.webp" width="72" alt="Vaishnavi Bobade" /> | **Vaishnavi Bobade** | Vice President |
| <img src="frontend/web/public/media/team/riddhi-somani.webp" width="72" alt="Riddhi Somani" /> | **Riddhi Somani** | General Secretary |
| <img src="frontend/web/public/media/team/rasika-itankar.webp" width="72" alt="Rasika Itankar" /> | **Rasika Itankar** | Secretary |
| <img src="frontend/web/public/media/team/krish-agrawal.webp" width="72" alt="Krish Agrawal" /> | **Krish Agrawal** | Joint Secretary |
| <img src="frontend/web/public/media/team/pranil-bankar.webp" width="72" alt="Pranil Bankar" /> | **Pranil Bankar** | Coordinator |

### This repository

| | | |
|---|---|---|
| <img src="frontend/web/public/media/team/shounak-joshi.webp" width="72" alt="Shounak Joshi" /> | **Shounak Joshi** ([@shounakjoshi88-a11y](https://github.com/shounakjoshi88-a11y)) | Owner: architecture, backend, database, security hardening, deployments, Android app, and the frontend redesigns in PRs #1–#2 |
| <img src="frontend/web/public/media/team/arpit-gupta.webp" width="72" alt="Arpit Gupta" /> | **Arpit Gupta** ([@guptajiengineer](https://github.com/guptajiengineer)) | Collaborator: shared his GitHub account and Codex (GPT-6.3 Astra) access, which made PRs #1–#2 possible |

> **Note on PR authorship:** PRs #1 and #2 appear under `@guptajiengineer` on
> GitHub because that is the account they were opened from. The code itself was
> written by Shounak Joshi, working through Arpit's account using the Codex
> access Arpit had provided. GitHub's contributor count therefore links those
> commits to `@guptajiengineer`; the authorship is credited correctly here.

### Full roster

<details>
<summary><strong>All 53 chapter members: role, year and branch (click to expand)</strong></summary>

<br/>

| Name | Role | Batch |
|---|---|---|
| Saidhiraj Kadwajiwar | President | 4th Year · CSE |
| Vaishnavi Bobade | Vice President | 4th Year · ECE |
| Riddhi Somani | General Secretary | 4th Year · AIML |
| Rasika Itankar | Secretary | 4th Year · CSE |
| Krish Agrawal | Joint Secretary | 4th Year · AIML |
| Pranil Bankar | Coordinator | 4th Year · AIML |
| Mansi Jumde | Overall Coordination & Team Engagement | 3rd Year · CSE |
| Harshita Agrawal | Overall Coordination & Team Engagement | 3rd Year · CSE |
| Uday Kasare | Video Production & Editing Lead | 3rd Year · ELEC |
| Aliasgher Husain | Coordinator Development Lead | 3rd Year · ENCS |
| Swanandi Kayarkar | Database & Documentation Lead | 3rd Year · ENCS |
| Arpit Gupta | Inter-College Relations Lead | 3rd Year · CYBER |
| Krish Asnani | Events & Logistics Lead | 3rd Year · ENCS |
| Ishan Manekar | Social Media & Content Lead | 3rd Year · AIML |
| Alishba Khan | Graphic Design & Creatives Lead | 3rd Year · DSA |
| Tanvir Kanoje | Finance & Sponsorships Lead | 3rd Year · CSE |
| Yashvi Thakkar | Technical & Web Development Lead | 3rd Year · AIDS |
| Samiksha Shukla | Video Production & Editing Lead | 3rd Year · AIDS |
| Shrutik Bhawsar | Public Relations & Publicity Lead | 3rd Year · CSE |
| Paras Tijare | Departmental Coordinator | 3rd Year · ECE |
| Richa Chandak | Technical & Web Development Lead | 3rd Year · CSE |
| Aishwarya Soni | Coordinator | 2nd Year · CSE |
| Janvi Jangid | Coordinator | 2nd Year · CSE |
| Prasiddhi Tawani | Coordinator | 2nd Year · CSE |
| Pruthwa Kothekar | Coordinator | 2nd Year · CSE |
| Trisha Thepale | Coordinator | 2nd Year · CSE |
| Rohit Khubalkar | Coordinator | 2nd Year · Robotics & AI |
| Swanandi Palsokar | Coordinator | 2nd Year · CSE |
| Divya Patki | Coordinator | 2nd Year · Robotics & AI |
| Nishtha Chandeliya | Coordinator | 2nd Year · ENCS |
| Anshul Dhote | Coordinator | 2nd Year · Robotics & AI |
| Aniruddha Kakde | Coordinator | 2nd Year · Robotics & AI |
| Agastya Katrojwar | Coordinator | 2nd Year · CSE |
| Arya Kulkarni | Coordinator | 2nd Year · CSE |
| Harendra Tomar | Coordinator | 2nd Year · ELEC |
| Hrudesh Jamdar | Coordinator | 2nd Year · ENCS |
| Chhavi Kanoje | Coordinator | 2nd Year · CSE |
| Rashmi Yadav | Coordinator | 2nd Year · CSE |
| Sakshi Rahangdale | Coordinator | 2nd Year · CSE |
| Shifa Akbani | Coordinator | 2nd Year · CSE |
| Shounak Joshi | Coordinator | 2nd Year · CSE |
| Shrunvat Pendke | Coordinator | 2nd Year · ECE |
| Khudaija Harmain | Coordinator | 2nd Year · CSE |
| Utkarsha Gosavi | Coordinator | 2nd Year · CSE |
| Ashmira Mirza | Coordinator | 2nd Year · CSE |
| Khushi Samanta | Coordinator | 2nd Year · CSE |
| Suryam Suneja | Coordinator | 2nd Year · CSE |
| Tanya Adaliya | Coordinator | 2nd Year · CSE |
| Kamakshi Palekar | Coordinator | 2nd Year · CSE |
| Tanishq Kale | Coordinator | 2nd Year · CSE |
| Abhay | Coordinator | 2nd Year |
| Parth Gawande | Coordinator | 2nd Year |
| Bhushan Madankar | Coordinator | 2026 Batch · CYBER |
</details>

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
supabase/migrations/  ordered SQL migrations: source of truth for the live DB
resources/            source PDFs (gitignored; contain personal phone numbers; never publish)
skills/               design skill notes used for the site's visual system
docs/                 design notes / decisions
~~~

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

## Image pipeline

- Browser compresses before upload: events 1600px WebP (q≈0.82), team photos
  square 800px, plus 480px/240px thumbnails.
- Uploads go straight to Supabase Storage bucket `content-images`
  (5 MB limit, image MIME allowlist, per-folder write policies).
- DB stores full + thumbnail URLs; the website serves responsive `srcset` with a
  bounded client-side upscale/sharpen so compressed images still display crisp.

## Public website notes

Home tells the chapter year as six stories ("Follow the roots") inside the full
13-event archive; About / Events / Team / Contact / Join complete the site.

- **Growing roots timeline:** the central banyan strand of each timeline entry is
  drawn live as you scroll: the stem extends downward, branches sprout in
  sequence, leaves pop in, and an orange growth tip rides the leading edge
  (`src/motion.js` + `.root-svg` in `public/story.css`). Reduced-motion shows
  fully grown roots instantly.
- Ivory/parchment editorial design with an ink banyan illustration over a Nagpur
  scene (two students, bicycle, Deekshabhoomi, terracotta sun), generated by
  seeded code; run `npm run art` in `frontend/web` to regenerate
  (`scripts/illustrate.mjs`). See `frontend/web/README.md` for artwork credits,
  editorial sources, and the standalone `/butterfly/` Three.js experiment
  (deferred loading, pause control, reduced-motion support).
- Events page: timeline/gallery views, search, filters, keyboard-accessible
  detail dialogs, date jump selector with prev/next. Works with JS disabled
  (static stories expanded) and uses live Supabase data when present.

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

Environment variables: backend: `SUPABASE_URL`, `SUPABASE_ANON_KEY` (publishable
key only, never a service-role key), `ADMIN_ORIGIN` (comma-separated CORS
allowlist), `PORT`, optional `DATABASE_URL`/`DIRECT_URL` for Prisma tooling,
`VERCEL_DEPLOY_HOOK_URL`. Admin: `VITE_API_URL` (required in production builds;
the APK points at `https://rbu-nagpur-api.vercel.app`).

## Database

Supabase free project (`oyqaczokmcryycxbwjia`, `ap-south-1`, $0/mo). Migrations in
`supabase/migrations/`, applied in order:

1. `20261211040000_create_core_schema.sql`: profiles, events, posts, juniors,
   approvals, audit_logs + RLS + triggers
2. `20261211043000_add_team_members_and_write_policies.sql`: team_members + write policies
3. `20261211050000_add_notifications_and_invites.sql`: notifications + invite tokens
4. `20261211060000_add_image_pipeline.sql`: thumbnail columns + `content-images` bucket
5. `20261211070000_security_hardening.sql`: status guards, storage limits/policies, EXECUTE revokes
6. `20261211080000_deep_audit_fixes.sql`: atomic invite accept, email immutability,
   content-freeze guards, least-privilege grants, image-URL checks

Free-tier caveats: the Supabase project pauses after ~1 week without activity
(500 MB DB / 1 GB storage / 5 GB bandwidth), and Vercel serverless functions can
cold-start. Keep-alive pings / a paid tier remove both.

## Android app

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
  `EI-Admin.apk` (gitignored; distributed out-of-band, not committed).

## Deployment notes

All three Vercel projects are connected to this repo with their Root Directory
set to their monorepo subfolder (`frontend/web`, `frontend/admin`, `backend`),
so pushes auto-deploy. Each project also has an Ignored Build Step command
that skips its build when the pushed commits didn't touch its subfolder
(so a README-only push shows green "ignored" statuses instead of pointlessly
rebuilding all three apps). Manual deploy from a subfolder still works:
`npx --yes vercel --prod --yes`.

## History

- **2026-12-10:** Architecture decisions approved (Fastify + Supabase, no-login
  public site, Owner-approval publishing).
- **2026-12-11:** System built end-to-end: schema/RLS, API, admin PWA, image
  pipeline; six-agent security audit + remediation; deployed to Vercel; Android
  APK built and tested on a real Android 9 phone (submit → approve → publish).
- **2026-12-12:** PR #1: banyan scroll-timeline redesign of the public site +
  admin sidebar redesign. PR #2: ivory editorial recompose: generated
  ink-banyan artwork, self-hosted Newsreader/Geist, shared Vite shell
  nav/footer, deferred Three.js leaves. Both PRs were authored by Shounak Joshi
  through Arpit Gupta's GitHub account (`@guptajiengineer`), using Codex
  (GPT-6.3 Astra) access provided by Arpit. Then: roots upgraded from a
  fade-reveal to a scroll-driven draw-on "growing" animation.

## Roadmap

- Admin mobile-app UX polish pass + backend hardening/optimization pass.
- Supabase dashboard: rotate Owner temp password, leaked-password protection, MFA.
- Break-glass second owner, uptime monitoring, and backups.

No open-source license file yet. Chapter project, all rights reserved by the
chapter. Personal data in `resources/` (phone numbers in roster PDFs) is
gitignored and must never be published.
