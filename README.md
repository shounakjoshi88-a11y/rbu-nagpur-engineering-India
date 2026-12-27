<p align="center">
  <img src="frontend/web/public/media/chapter.webp" alt="Engineering India" height="72" />
  &nbsp;&nbsp;&nbsp;
  <img src="frontend/web/public/media/university.webp" alt="Ramdeobaba University, Nagpur" height="64" />
</p>

<h1 align="center">Engineering India, RBU Nagpur</h1>

<p align="center">
  <strong>Think nationally. Act locally.</strong><br/>
  The official website, admin system, Android app and API of the Engineering India chapter at<br/>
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

- [Overview](#overview)
- [Live deployments](#live-deployments)
- [System architecture](#system-architecture)
- [Request lifecycles](#request-lifecycles)
- [How publishing works](#how-publishing-works)
- [Roles, authentication and access control](#roles-authentication-and-access-control)
- [Security posture](#security-posture)
- [Notifications and push delivery](#notifications-and-push-delivery)
- [Image pipeline](#image-pipeline)
- [Public website](#public-website)
- [Admin app and Android app](#admin-app-and-android-app)
- [Tech stack and languages](#tech-stack-and-languages)
- [Repository layout](#repository-layout)
- [Documentation](#documentation)
- [Local development](#local-development)
- [Environment variables](#environment-variables)
- [Database](#database)
- [Deployment notes](#deployment-notes)
- [Team](#team)
- [History](#history)
- [Roadmap and open tasks](#roadmap-and-open-tasks)
- [License and data handling](#license-and-data-handling)

## Overview

This repository contains the complete digital presence and back office of the Engineering India
chapter at Ramdeobaba University, Nagpur:

- **Public website** (`frontend/web`): a static, fast, login-free site with six pages (Home, About,
  Events, Team, Contact, Join us) plus a standalone `/butterfly/` experiment. Published content is
  loaded live from Supabase with a static fallback when JavaScript is disabled or the feed returns
  nothing.
- **Admin PWA** (`frontend/admin`): a mobile-first installable web app used by chapter admins and
  the Owner to submit events, team profiles and candidate registrations, review approvals, manage
  invites and accounts, ban or unban users, read notifications and inspect the audit log.
- **EI Admin Android app** (`frontend/admin/android`): the same admin PWA wrapped with Capacitor 9,
  with native image picking, Google sign-in through the Credential Manager account sheet (Custom
  Tab and deep link fallback), local notifications and Firebase Cloud Messaging push for closed-app
  alerts.
- **API** (`backend`): a Fastify 5 + TypeScript service deployed as a Vercel serverless function. It
  validates requests, guards roles, forwards the caller's Supabase JWT to PostgREST, writes audit
  entries, creates notifications and sends FCM pushes. It never uses a service-role key.
- **Database, Auth and Storage** (`supabase/migrations`): Supabase project
  `oyqaczokmcryycxbwjia` in `ap-south-1` on the free tier. Row Level Security, triggers and
  security-definer RPCs enforce the rules in the database itself.

Everything runs at **$0 per month** on free tiers: Vercel Hobby for the three deployments, Supabase
Free for Postgres, Auth and Storage, and Firebase Spark for FCM. No paid service is required for
normal chapter operations.

Documentation style: this repository avoids em dashes in its Markdown files.

## Live deployments

| What | URL | Vercel project | Source root |
|---|---|---|---|
| Public website | https://rbu-nagpur-engineering-india.vercel.app | `rbu-nagpur-engineering-india` | `frontend/web` |
| Admin app (PWA) | https://rbu-nagpur-admin.vercel.app | `rbu-nagpur-admin` | `frontend/admin` |
| API | https://rbu-nagpur-api.vercel.app (`/health` returns `{"ok":true,...}`) | `rbu-nagpur-api` | `backend` |
| Database / Auth / Storage | Supabase project `oyqaczokmcryycxbwjia` (`ap-south-1`) | - | `supabase/migrations/` |
| Push messaging | Firebase project `ei-admin-c3781` (Spark plan, $0/month) | - | `frontend/admin/android/` |

All three Vercel projects use the same GitHub repository
(`shounakjoshi88-a11y/rbu-nagpur-engineering-India`), each with its own Root Directory. Pushes to
`main` auto-deploy only the projects whose subfolder changed, thanks to per-project Ignored Build
Step commands.

## System architecture

```mermaid
flowchart LR
    V["Visitors<br/>(no login)"] --> W["Public website<br/>Vite static build<br/>Vercel CDN"]
    W -->|"published rows only (RLS)"| DB[("Supabase Postgres")]
    W -->|"public photos"| ST[("Storage<br/>content-images")]

    subgraph ADM["Admin side"]
        PWA["Admin PWA<br/>mobile-first"]
        APK["EI Admin<br/>Android app<br/>Capacitor 9"]
    end

    PWA -->|"GIS ID token / OAuth PKCE"| AUTH["Supabase Auth<br/>Google provider"]
    APK -->|"Credential Manager / Custom Tab"| AUTH
    AUTH -.->|"JWT"| API
    PWA --> API["Fastify API<br/>Vercel serverless<br/>JWT forward + RBAC"]
    APK --> API
    API -->|"user JWT, RLS applies"| DB
    API -->|"compressed uploads"| ST
    API -->|"FCM HTTP v1"| FCM["Firebase Cloud Messaging"]
    FCM -->|"background / closed app"| APK
    AUTH -.->|"role checks, allowlist guard, bans"| DB
```

Key properties:

- **No service-role key exists** in code or environment. Every database query runs either as the
  anonymous role (public reads) or with the signed-in user's JWT forwarded to PostgREST (staff
  operations), so Row Level Security applies to both the browser and the API.
- **Publishing is instant and requires no rebuild.** Approved content has `status = published` in
  Postgres; the public website reads it live from Supabase. An optional Vercel deploy hook can also
  be triggered after approval.
- **Strict allowlist authentication.** Only Google accounts that pass the private server-side
  allowlist can sign in. The allowlist values live only in the live database's `private` schema
  and are never written in the repo, client bundle, API code or error messages. The rule is
  enforced by auth triggers on `auth.users`, in RLS helper functions and in restrictive RLS
  policies on every app table and on `storage.objects`. The API checks the database result on
  every request; the client does not mirror the rule.
- **Low overhead and egress by design:** static-first public site, explicit column lists on every
  query, cached public API responses (`max-age=60, s-maxage=60, stale-while-revalidate=300`),
  client-side image compression before upload and bounded client-side image enhancement on display.
- **The database is the final authority.** Even if a client bypassed the API and wrote directly to
  PostgREST, triggers and RLS prevent role changes, status spoofing, editing published content,
  changing `created_by`, changing profile emails and access by banned or ineligible accounts.

### Components at a glance

| Component | Path | Runtime | Responsibility |
|---|---|---|---|
| Public site | `frontend/web` | Vite 8 static build on Vercel CDN | Six pages, editorial design, live Supabase feed, motion, artwork, `/butterfly/` experiment |
| Admin PWA | `frontend/admin` | Vite 8 TypeScript PWA on Vercel | Submit, My submissions, Notifications, Account, Approvals, Accounts and Audit tabs |
| Android app | `frontend/admin/android` | Capacitor 9, Java shell, minSdk 26 | EI Admin v1.4, OAuth deep link, native camera picker, local notifications, FCM |
| API | `backend` | Node.js, Fastify 5, TypeScript, Vercel serverless | Public feeds, content CRUD, juniors, approvals, users, invites, bans, notifications, devices, audit |
| Database | `supabase/migrations` | PostgreSQL with RLS, triggers, RPCs | Schema, security policies, invite acceptance, ban system, owner bootstrap |
| Shared code | `frontend/shared` | Reserved | Scaffolding for future shared types and client helpers |

## Request lifecycles

### Visitor reads published content

```mermaid
sequenceDiagram
    participant Visitor
    participant Site as Public website
    participant SB as Supabase (anon key)
    participant DB as Postgres with RLS

    Visitor->>Site: Open page
    Site->>SB: Select published events / posts / team_members
    SB->>DB: Query as anon role
    DB-->>SB: Only rows where status = published
    SB-->>Site: JSON rows (explicit columns)
    Site-->>Visitor: Cards rendered (or static fallback if empty / JS off)
    Site->>SB: Storage public URL for images
    Site-->>Visitor: Optimized responsive images
```

The public site calls Supabase directly with the publishable key stored in
`frontend/web/public/site-config.js`. That key is safe to expose because the `anon` role has
`SELECT` only on published rows of `events`, `posts` and `team_members`, plus public read on the
`content-images` bucket. The Fastify API exposes the same data under `/public/*` for consumers that
prefer an HTTP API.

### Admin signs in with Google

```mermaid
sequenceDiagram
    participant Admin
    participant App as Admin PWA / EI Admin
    participant SB as Supabase Auth
    participant G as Google Identity
    participant API as Fastify API
    participant DB as Postgres

    Admin->>App: Tap "Continue with Google"
    alt Web browser (Google Identity Services)
        App->>G: GIS account chooser with hashed nonce
        G-->>App: ID token credential
        App->>SB: signInWithIdToken(provider google, token, raw nonce)
    else Web PKCE fallback
        App->>SB: signInWithOAuth(provider google, PKCE, prompt=select_account)
        SB->>G: Authorization request
        G-->>SB: Callback with code
        SB-->>App: Redirect back to admin origin with ?code
        App->>SB: supabase-js auto-detects PKCE code
    else Android app (Credential Manager)
        App->>G: System account chooser sheet with hashed nonce
        G-->>App: ID token credential
        App->>SB: signInWithIdToken(provider google, token, raw nonce)
    else Android app (Custom Tab fallback)
        App->>SB: signInWithOAuth(skipBrowserRedirect, prompt=select_account)
        App->>G: Open authorization URL in Chrome Custom Tab
        G-->>SB: Callback with code
        SB-->>App: Redirect to in.rbu.eiadmin://auth-callback?code
        App->>App: appUrlOpen / getLaunchUrl deep link
        App->>App: Browser.close()
        App->>SB: exchangeCodeForSession(code)
    end
    App->>API: GET /me with Bearer JWT
    API->>SB: auth.getUser(token)
    API->>DB: rpc("api_identity") as user
    DB-->>API: allowed, banned, banned_reason, role
    API->>DB: select profile (RLS applies)
    API-->>App: Profile or 403 error
    App-->>Admin: Admin panel, invite screen or concise error
```

- Web prefers Google Identity Services on secure origins. The official GIS button is rendered over
  the branded **Continue with Google** control with `use_fedcm_for_button: true`, a one-time
  `prompt()` after render lets supported Chrome show its native FedCM sign-in card, the hashed
  nonce goes to `google.accounts.id.initialize`, and the raw nonce goes to
  `supabase.auth.signInWithIdToken({ provider: "google", token, nonce })` after Google returns the
  ID token (Supabase performs the server-side verification). If GIS is unavailable, web falls back
  to Supabase OAuth with PKCE.
- Both the web fallback and native clients use `flowType: "pkce"` with `detectSessionInUrl: true`.
- OAuth requests include `queryParams: { prompt: "select_account" }`. Eligibility is enforced
  server-side by the private database allowlist; the client sends no domain hint and does not
  mirror the rule.
- On the web PKCE fallback, Supabase JS automatically handles the `?code=` callback in `init()` and
  the app strips OAuth query parameters with `cleanAuthUrl()`.
- On Android, sign-in first tries Credential Manager: the local `GoogleCredential` plugin shows the
  system account chooser sheet and returns an ID token, exchanged through
  `signInWithIdToken` with the raw nonce. Dismissing the sheet shows the cancelled message. If
  Credential Manager is unavailable, the app opens the authorization URL in `@capacitor/browser`
  (`skipBrowserRedirect: true`), receives the custom-scheme callback, closes the Custom Tab and
  exchanges the code itself. `App.addListener("appUrlOpen")` and `App.getLaunchUrl()` are both
  handled, with URL and code de-duplication.
- A stale auth error flash is cleared when an existing session is found at startup or a new session
  is established; cancellation and `/me` errors stay visible.
- An ineligible session is rejected by `GET /me` with HTTP 403 and the generic message
  `You do not have access to this application.`, then signed out locally.

### Admin submits content, Owner approves and publishes

```mermaid
sequenceDiagram
    participant Admin
    participant API as Fastify API
    participant DB as Postgres
    participant Owner
    participant Push as FCM / device

    Admin->>API: POST /events (or /team-members) with submit: true
    API->>DB: Insert row as admin JWT (status draft, created_by = admin)
    API->>DB: Update status = pending, insert approval, insert audit log
    API->>DB: Insert notification for each owner
    API->>Push: Best-effort FCM push to owner devices
    Owner->>API: GET /approvals
    API-->>Owner: Pending queue enriched with title, image, description
    Owner->>API: POST /approvals/:id/decide with decision approved
    API->>DB: Atomic claim approval where decision = pending
    API->>DB: Set subject status = published, published_at = now()
    API->>DB: Audit approval.decided, notify submitter
    API->>Push: Best-effort FCM push to submitter
    API-->>Owner: Decision result
    DB-->>Site: Published row appears in live feed
```

## How publishing works

```mermaid
flowchart TD
    A["Admin creates draft<br/>event / post / team profile / junior"] --> B["Submit for approval"]
    B --> C[("Row status = pending<br/>Approval decision = pending")]
    C --> D{"Owner reviews<br/>Approvals tab"}
    D -->|Approve event / post / team profile| E["status = published<br/>published_at set<br/>atomic claim"]
    D -->|Approve junior| F["status = approved<br/>reviewed_by set"]
    D -->|Reject| G["status = rejected<br/>back to My submissions"]
    G --> H["Admin edits and resubmits"]
    H --> C
    E --> I["Live on website instantly"]
    F --> J["Draft team profile created<br/>if email not already present"]
    E -.-> K["Notifications + audit log at every step"]
    G -.-> K
```

Content rules:

- **Events** require `starts_at`. The API accepts dates from `2020-01-01` up to now plus five years.
  Past dates are allowed for backfilled or corrected events, but the admin UI only unlocks past dates
  when the admin ticks "This is a past event". `ends_at` must be at or after `starts_at`. Past and
  upcoming sections on the website are classified dynamically by `starts_at > now`, so a future
  event moves to the archive automatically with no manual editing.
- **Posts** support title, slug, excerpt, body, image and thumbnail.
- **Team members** support name, role title, year, branch, photo, email, LinkedIn, Instagram and
  `sort_order`, ordered on the site by `sort_order` then `created_at`.
- **Juniors** are candidate registrations containing personal data. Only the Owner and the admin
  who registered a candidate can read that candidate. Non-owners can edit only draft or rejected
  candidates. On approval the candidate moves to `approved`, and the API creates one draft
  `team_members` row (role title `Coordinator`) if no team member already has the same email.
- **Status ownership:** only the Owner can set `published`, `approved` or `rejected`, or edit
  published or approved rows. Admins can withdraw a pending row back to `draft` (which cancels the
  pending approval via `cancel_pending_approval`) and then edit and resubmit.
- **One-request create and submit:** `POST /events`, `POST /posts`, `POST /team-members` accept
  `submit: true` to create the row and its pending approval, notification and audit entry in one
  round trip. If approval creation fails, the row is reverted to `draft`.
- **Slugs** are generated from the title, normalized to lowercase alphanumeric with hyphens, capped
  at 80 characters, and retried with a random 4-digit suffix on unique conflicts (up to 5 attempts).
- **Deletion** of content rows and juniors is Owner-only. Deleting a content row also attempts a
  best-effort cleanup of its `content-images` objects.

### Data model

```mermaid
erDiagram
    PROFILES ||--o{ EVENTS : creates
    PROFILES ||--o{ POSTS : creates
    PROFILES ||--o{ TEAM_MEMBERS : creates
    PROFILES ||--o{ JUNIORS : registers
    PROFILES ||--o{ APPROVALS : submits
    PROFILES ||--o{ NOTIFICATIONS : receives
    PROFILES ||--o{ DEVICE_TOKENS : registers
    PROFILES ||--o{ INVITES : creates
    PROFILES ||--o{ AUDIT_LOGS : "actor in"
    AUTH_USERS ||--|| PROFILES : "id match"
    AUTH_USERS ||--o| BANS : "may be banned"
    APPROVALS }o--o| EVENTS : "subject (event)"
    APPROVALS }o--o| POSTS : "subject (post)"
    APPROVALS }o--o| TEAM_MEMBERS : "subject (team_member)"
    APPROVALS }o--o| JUNIORS : "subject (junior)"
```

The full table definitions, constraints, triggers, RPCs, grants and RLS policy matrix are documented
in [docs/database.md](docs/database.md).

## Roles, authentication and access control

### Roles

| Role | How it is granted | Capabilities |
|---|---|---|
| **Owner** | Bootstrapped through `private.owner_emails` on first Google login (seeded out of band), or granted by an existing Owner | Approve/reject submissions, publish, edit any content, delete content, manage accounts, change roles, invite admins or owners, ban/unban users, view the audit log |
| **Admin** | Owner invite link (7 days) or role change by an Owner | Submit events, posts, team profiles and candidate registrations; view and edit own drafts/rejected rows; withdraw pending submissions; view own candidates; use notifications and account screens |
| **User** | Default for any other eligible Google account | Minimal authenticated role. Can view their own profile and notifications; the submit screen shows an "Admin access needed" card |

### Private allowlist guard

- Eligible addresses are configured only in the live database's `private.auth_config` table,
  seeded out of band. No address rule or owner address is committed to the repository, bundled
  into the admin app, returned in API errors or written into docs.
- `public.is_allowed_email(p_email)` is a `stable` `security definer` function that reads
  `private.auth_config`; execute is revoked from `public`, `anon`, `authenticated` and
  `service_role`.
- A `BEFORE INSERT OR UPDATE` trigger on `auth.users` rejects new ineligible accounts and email
  changes with a generic `42501` message. `sync_profile_email()` keeps `profiles.email` in sync.
- Migration 10 dropped the old public `owner_emails` table and moved Owner bootstrap into
  `private.owner_emails`. The `private` schema is not exposed through the Supabase API.
- The database has no password provider UI in EI Admin. Sign-in is Google OAuth only.
- The previous owner account was removed from `auth.users` on 2026-12-18. Any ineligible account
  gets HTTP 403 `{"error":"You do not have access to this application."}` from the API and the
  client signs out locally. Only eligible accounts remain in `auth.users`.

### Google Cloud and Supabase OAuth configuration

EI Admin uses its own dedicated Google OAuth client named `EI Admin`, separate from rbu-pyq. The
configuration is:

1. **Google Cloud Console**: create a **Web application** OAuth client named `EI Admin`, add
   `https://rbu-nagpur-admin.vercel.app` to Authorized JavaScript origins, and set the only
   Authorized redirect URI to `https://oyqaczokmcryycxbwjia.supabase.co/auth/v1/callback`. The
   client ID is
   `873037976099-dkaj4vp4t5397e07gea7lhu444ncqi4p.apps.googleusercontent.com`. The secret is not
   stored in the repository. The rbu-pyq client is left untouched. The JavaScript origin enables
   the web Google Identity Services popup; the redirect URI serves Android and the web PKCE
   fallback.
2. **Supabase dashboard** (project `oyqaczokmcryycxbwjia`): Authentication > Providers > Google,
   enable the provider and paste the EI Admin client ID and secret.
3. **Supabase URL configuration**:
   - Site URL: `https://rbu-nagpur-admin.vercel.app`
   - Redirect URLs:
     - `https://rbu-nagpur-admin.vercel.app/**`
     - `http://localhost:5173/**`
     - `in.rbu.eiadmin://auth-callback`
4. No client secret is stored in the repository or in any `VITE_*` variable. Only the publishable
   key is used by clients.

Step-by-step setup and troubleshooting are in [docs/authentication.md](docs/authentication.md).

### Invites

The Owner creates accounts through invite links, with no service-role key and no manual dashboard
user creation:

1. `POST /users/invite` validates the email shape, role (`admin` or `owner`) and optional full
   name. The database trigger validates eligibility against the private allowlist.
2. A 256-bit random token (32 bytes, 64 hex characters) is generated. Only its SHA-256 hash is
   stored in `invites.token_hash`; the plaintext is returned once in `acceptPath` and `acceptUrl`.
3. Expiry is 2 days for owner invites and 7 days for admin invites. The `invites_validate_email`
   trigger normalises and validates the email against the private allowlist, and a unique partial
   index allows only one pending invite per email.
4. The invitee opens `https://rbu-nagpur-admin.vercel.app/#accept-invite=<token>`, signs in with
   Google and taps "Accept invite". The app saves the token under `localStorage` key
   `ei_pending_invite`, so it survives the OAuth redirect, and offers "Not now" to dismiss it
   (`dismissInvite()` clears the key and the URL hash).
5. `POST /auth/accept-invite` hashes the token and calls the security-definer RPC `accept_invite`.
   The RPC re-checks that the caller is an allowed, unbanned eligible user, atomically claims
   the invite (`UPDATE ... WHERE accepted_at IS NULL ... AND lower(email) = caller email`), sets
   the transaction-local GUC `app.invite_grant`, and updates the caller's profile role and name.
   The role trigger only honours this GUC inside the same transaction, so it cannot be reused
   later.
6. The Owner can list invites and revoke unaccepted ones (`DELETE /users/invites/:id`).

### Bans

- Owners can ban any non-owner account with a reason (3 to 500 characters in the API, up to 1000
  in the table) and an optional future expiry date. Owners cannot ban themselves or another owner.
- `is_allowed_user()` returns false for a banned account while `active = true` and
  (`expires_at IS NULL OR expires_at > now()`). Every RLS policy and the restrictive `allowed users
  only` policy reject that account. `current_user_role()` and `is_owner()` also return null or
  false, and the API rejects the caller with HTTP 403 and the ban reason.
- `list_bans()` returns only active, unexpired bans to Owners. `unban_user()` deactivates the row.

## Security posture

Defense in depth, from client to database:

| Layer | Controls |
|---|---|
| **Client UI** | Concise Google-only login; no allowlist rule in the bundle; disallowed sessions signed out on a 401 or 403 from `/me`; owner-only tabs hidden for other roles; HTML escaping on every rendered value; non-owner editing rules mirrored from API |
| **Transport and headers** | HTTPS on Vercel; Helmet on API; per-app Content-Security-Policy with `default-src 'self'`, `script-src 'self'`, `script-src-attr 'none'`, `frame-ancestors 'none'`, `base-uri 'self'`, `form-action 'self'`, `object-src 'none'`, `worker-src 'none'`; the admin CSP additionally allows Google Identity Services origins (`accounts.google.com/gsi/`) for its web sign-in popup; `X-Frame-Options: DENY`; `X-Content-Type-Options: nosniff`; `Referrer-Policy: strict-origin-when-cross-origin`; `Permissions-Policy: camera=(), microphone=(), geolocation=()` |
| **API** | JWT verification with Supabase `auth.getUser(token)`; eligibility from the database `api_identity` RPC (allowed and not banned); role guards (`staffOnly`, `ownerOnly`); input validation and field whitelists; CORS restricted to `ADMIN_ORIGIN` with `GET`, `HEAD`, `POST`, `PATCH`, `DELETE` and `OPTIONS` methods; body limit 256 KB; global rate limit 300 requests/minute per IP; targeted limits (invite create 20/min, invite accept 10/min, ban/unban 30/min); authorization header redacted from logs; 5xx responses return only `Internal server error` |
| **PostgreSQL** | RLS enabled on every app table; restrictive `allowed users only` policy on all 10 public tables and `storage.objects`; role-scoped permissive policies; status-guard triggers on events, posts, team_members and juniors; role-change guard trigger; profile email/id immutability trigger; auth.users domain trigger; audit actor email forced from profiles; least-privilege table grants; `SECURITY DEFINER` functions with `search_path = ''` and narrowed EXECUTE grants |
| **Storage** | Public read bucket `content-images`; 5 MB object limit; MIME allowlist (`image/webp`, `image/jpeg`, `image/png`); inserts and updates must be under the caller's `<uid>/` folder by an admin or owner; owner may delete any object; image URL columns are CHECK-constrained to this project's storage URL or legacy `/media/` paths |
| **Audit** | Every significant action writes to `audit_logs` with actor, action, subject and metadata; inserts are best-effort so they never break a request; Owner-only read access through `GET /audit-logs` |
| **Secrets** | No service-role key anywhere; only publishable keys in client code; FCM service account JSON supplied through the backend environment variable `FCM_SERVICE_ACCOUNT`; no secrets committed |

Rate limits verified locally: 429 responses fire as expected for invite creation and acceptance.

## Notifications and push delivery

Notifications work like a messaging app when the admin app is open or closed:

1. **In-app notification row**: `notify()` and `notifyOwners()` insert rows into `notifications`
   with an allowlisted type: `approval.requested`, `approval.decided`, `role.updated` or
   `user.joined`.
2. **While the app is open**: the admin app polls `/notifications/unread-count` every 25 seconds
   while visible, refreshes on `visibilitychange`, and shows a custom heads-up banner at the top of
   the screen (same visual language as a system notification, dismissible by close button, tap or
   upward swipe). Tapping opens the Notifications tab. Polling pauses while the app is hidden.
3. **While the app is alive in the background (native)**: `@capacitor/local-notifications` creates
   a high-importance channel `approvals` and schedules a local notification for the newest unseen
   item using a numeric ID derived from the notification UUID. The channel uses importance 5,
   visibility 1, vibration, lights `#92432e` and the default sound, with small icon `ic_stat_ei`.
4. **When the app is backgrounded or killed**: `@capacitor/push-notifications` registers the device
   and sends the FCM token to `POST /devices`. The backend `sendPushToUsers()` signs a Google
   service-account JWT (RS256), exchanges it for an OAuth access token (cached for about an hour),
   and sends FCM HTTP v1 **notification** messages with:
   - `android.priority: "HIGH"` and `ttl: "86400s"`
   - `channel_id: "approvals"`, `icon: "ic_stat_ei"`, `color: "#92432e"`
   - `notification_priority: "PRIORITY_MAX"`, `visibility: "PUBLIC"`, default sound and vibration
   - a notification `tag` of `<subjectType>:<subjectId>` so repeated updates replace each other
   - `data` with `type`, `title`, `body`, `subjectType`, `subjectId`
   Because these are notification messages (not data-only messages), Android displays a system
   heads-up banner even when the app process is not running. Tapping it opens the Notifications tab
   through `pushNotificationActionPerformed`.
5. **Token hygiene**: tokens are upserted per device (`onConflict: "token"`), capped at 20 tokens
   per fan-out, and automatically deleted when FCM reports `UNREGISTERED`, `INVALID_ARGUMENT` or
   `NOT_FOUND`.
6. **If FCM is not configured** (`FCM_SERVICE_ACCOUNT` unset), push is skipped with a one-time log
   line while in-app notifications, heads-up banners and local notifications continue to work.

Setup requirements for closed-app push:

- `frontend/admin/android/app/google-services.json` must exist for Firebase project
  `ei-admin-c3781` (gitignored; currently present locally). Debug signing SHA-1 is
  `41:5A:50:D4:FA:B0:C5:64:3D:58:06:5F:E6:18:EC:D0:14:E2:CD:85`; the same SHA-1 must be registered in
  Firebase for the debug build, and the release signing SHA-1 must be added for release builds.
- Backend env var `FCM_SERVICE_ACCOUNT` must contain the full Firebase service-account JSON
  (project_id, client_email, private_key).
- Android 13+ asks for `POST_NOTIFICATIONS` at runtime; the app requests it before registering push.

## Image pipeline

### Upload path (admin app)

`frontend/admin/src/features/images/` runs entirely in the browser or WebView:

1. Decode with EXIF orientation using `createImageBitmap(file, { imageOrientation: "from-image" })`,
   with an `<img>` fallback for older WebViews.
2. Compose a crop: events keep aspect ratio, team portraits take a centred square crop.
3. Downscale with progressive halving steps when reduction exceeds 2x, then a final high-quality
   draw, to avoid aliasing.
4. Encode with an adaptive budget, preferring WebP and falling back to JPEG:
   - Events: long edge 1600 px, thumbnail 480 px, start quality 0.84, minimum 0.66, soft ceilings
     520 KB main and 95 KB thumb.
   - Team: 800 px square, thumbnail 240 px square, start quality 0.84, minimum 0.68, soft ceilings
     260 KB main and 45 KB thumb.
   - If the encoded file is still above the soft ceiling, the canvas shrinks and re-encodes.
   - The thumbnail is never allowed to be heavier than the main image.
5. Upload both files in parallel to Supabase Storage bucket `content-images` under the path
   `<uid>/<events|team>/<timestamp>-<random>.<ext>` and its `-thumb` variant, with one retry and a
   450 ms pause, `upsert: false`, `cacheControl: 31536000`.
6. The returned public URLs are stored in `image_url` and `image_thumb_url` (or `photo_url` and
   `photo_thumb_url`).

On Android the native `@capacitor/camera` gallery picker is used instead of the WebView file input
because file inputs are unreliable on older Android WebViews. The web app uses a regular file input.

### Database and storage safeguards

- Bucket `content-images` is public-read with a 5 MB limit and MIME allowlist.
- Write policies require the object's first folder segment to equal the caller's user ID and the
  caller to be an admin or owner in `profiles`.
- URL CHECK constraints pin stored image URLs to
  `https://oyqaczokmcryycxbwjia.supabase.co/storage/v1/object/public/content-images/...` or the
  legacy relative `/media/...` paths.
- Deleted content triggers a best-effort removal of referenced storage objects.

### Display path (public website)

- The public site uses the stored full image and thumbnail URLs with responsive sizing.
- `frontend/web/public/upscale.js` lazily enhances public event, team and dialog images on high-DPI
  screens when the stored pixels are lower than the device needs. It uses an `IntersectionObserver`,
  a bounded queue (one active job), a CORS re-fetch, stepped bilinear enlargement up to a pixel
  budget (max edge 2048, max 2.4 megapixels, max scale 2, supersample 1.14, DPR capped at 2.5), a
  light unsharp mask, a small LRU cache (28 entries) and blob URL cleanup on `pagehide`. Any error
  leaves the original image untouched. It is CSP-safe and worker-free.

## Public website

The public site is a six-page static site built by Vite with no login and no client-side router.
Pages: `index.html` (Home), `about.html`, `events.html`, `team.html`, `contact.html`, `join.html`,
plus the standalone `/butterfly/` Three.js experiment in `public/butterfly/`.

- **Build-time shell injection:** the Vite plugin in `frontend/web/vite.config.ts` transforms each
  HTML page and replaces `<!-- chapter-header -->` and `<!-- chapter-footer -->` with markup from
  `src/components/layout/shell.ts`. Navigation, logo lockup and footer stay in sync across all
  pages, and remain ordinary links when JavaScript is unavailable.
- **Design language:** ivory and parchment editorial layout, ink banyan illustration over a Nagpur
  scene (two students, a bicycle, Deekshabhoomi, a terracotta sun), real club logos, self-hosted
  subset Newsreader, Geist and Noto Serif Devanagari fonts, brand icons and Lucide icons.
- **Home:** tells the chapter year as six story moments ("Follow the roots") linked to specific
  event entries in the full 13-event archive. Keep anchors aligned when featured events change.
- **Events page:** timeline and gallery views, search, text filters, timeframe filters, keyboard
  accessible detail dialogs, date jump selector with previous/next controls. Published events have
  no category field, so their filter is text-based. Static event IDs remain available for direct
  links. With JavaScript disabled the static stories stay expanded.
- **Team page:** faculty coordinator, leading positions and grouped roster with portraits, flip
  cards and brand icons for social links where available.
- **About page:** network background (founded 2010, eight colleges, 350+ coordinators, describing
  the wider national organisation), local partnerships, Vidarbha Vaibhav, Abhyudaya, chapter
  records, rendered in editorial hairline and ledger style rather than card templates.
- **Contact and Join pages:** contact opens an email draft in the visitor's mail app; Join explains
  how to get started and where to help, also using email until a recruitment form exists.
- **Motion and scroll effects:**
  - `src/motion.js`: observes nearby timeline entries, updates the date jump selector, previous and
    next buttons and the reading progress track. The growing-root SVG timeline draws the banyan
    strand live as you scroll (stem, branches, leaves, orange growth tip). Reduced motion shows the
    fully grown roots immediately. `.chapter-track` stays above scrolling photos and full width
    edge-to-edge on Home and Events.
  - `src/wind.js`: deferred Three.js perspective projection of falling leaves onto a transparent 2D
    canvas in the hero. It loads only when the hero is visible and animation is allowed, caps the
    pixel budget, stops when paused, offscreen or hidden, and is skipped under reduced motion or
    Save-Data.
  - `public/theme-flag.js` and `public/tree-bg.js`: optional dot-matrix banyan and LED-field theme
    experiments, deterministic and reduced-motion aware.
- **Dynamic data:** `public/dynamic.js` enhances the static archive and roster with search, filters
  and dialogs. A successful non-empty response from the Supabase feed replaces the static directory;
  failures keep the static content. It also handles image fallbacks (initials for team, calendar
  glyph for events).
- **Image enhancement:** `public/upscale.js` as described above.
- **Animation restraint:** lively/terracotta pack animations are disabled; there is only a slight
  hover lift. Risograph orange matches the homepage banyan shade; green is slightly darker for
  contrast. The Events festival artwork is a local SVG (`public/art/events-festival.svg`, viewBox
  `0 0 1100 690`). Mobile roots and junctions are aligned and the desktop roots are undisturbed.
- **Artwork:** run `npm run art` in `frontend/web` to regenerate the seeded banyan plates and the
  admin sign-in background from `scripts/illustrate.mjs`. Hand-coded SVGs live in `public/art/`.
  Artwork credits, font credits and editorial sources are in
  [frontend/web/README.md](frontend/web/README.md).
- **CSP:** `frontend/web/vercel.json` sets a strict CSP (`script-src 'self'`, `script-src-attr
  'none'`, no workers), plus `X-Frame-Options: DENY`, `nosniff`, strict referrer policy and
  Permissions-Policy.

Detailed page and script notes are in [docs/website.md](docs/website.md).

## Admin app and Android app

`frontend/admin` is one mobile-first TypeScript single-page app that builds to a PWA and wraps into
the Android app. `src/main.ts` boots `src/init.ts`, which starts the app, wires auth and the
updater, then hands off to the shell router; screens live in `src/pages/` and behaviour in
`src/features/`. It has no framework dependency: plain DOM rendering with careful escaping and
event wiring.

### Screens and tabs

| Tab | Who sees it | What it does |
|---|---|---|
| **Submit new** | Admin and Owner (other roles see "Admin access needed") | Segmented forms for Event, Team profile and Candidate, with image dropzone, compression preview, past-event toggle for dates and inline validation. Posts exist in the API for content management |
| **My submissions** | All signed-in staff | Lists the user's events, team profiles and candidates with status chips, edit/resubmit/withdraw controls, and withdraws pending items to draft |
| **Notifications** | All signed-in users | Unread and read notification list with icons per type, unread badge and mark-read actions |
| **Account** | All signed-in users | Profile card with Google profile photo and initials fallback, role explanation, display name edit, Google account info, app version with update check/download and local sign-out |
| **Approvals** | Owner only | Pending queue enriched with subject title, description, image, venue and dates; Approve or Reject with optional comment; decision history filter |
| **Accounts** | Owner only | Invite form (email, full name, role) producing a single-use link with copy and share actions; pending invites with revoke; account table with role selector, Save, Ban (prompt for reason) and Unban, plus status chips |
| **Audit log** | Owner only | Latest 100 actions with time, actor email, action pill and subject type |

Behavioral details:

- Login is a single "Continue with Google" card with one round EI mark, concise copy and a lower
  card position on mobile. The top header is hidden on auth screens via `html.is-auth`.
- Google sign-in uses the flow described above. Web prefers GIS ID-token sign-in with a branded
  button and an official GIS overlay, and falls back to `detectSessionInUrl` with PKCE; native
  builds prefer the Credential Manager account sheet and fall back to Custom Tabs with the
  `in.rbu.eiadmin://auth-callback` deep link.
- The pending invite token is stored in `localStorage` (`ei_pending_invite`) and restored after
  OAuth. The invite screen offers Accept invite, Use a different account and Not now.
- A `401` or `403` from `GET /me` signs the user out locally and shows the returned error.
- Buttons, inputs and cards use warm, springy mobile interactions and subtle pressed states, with
  no brown/blue press fills or tap highlights. Pressed states remain subtle and accessible.
- Reduced-motion preferences disable non-essential animations.
- The PWA manifest defines name `EI Admin - Engineering India RBU Nagpur`, short name `EI Admin`,
  standalone display, paper theme `#faf9f5` and 192/512/maskable icons.
- The Account tab shows the current app version and a **Check for updates** button. On Android,
  newer GitHub Releases also surface as a bottom update pill on every other tab plus a one-time
  local notification, with a Download and install action that runs inside the app.

### In-app updates

Android releases are published on GitHub Releases in **two update channels**, one release per
channel for every version: `android-v<versionName>` (stable, normal APKs) and
`android-<versionName>-vivo` (vivo/iQOO APKs). Each APK has its channel compiled in through the
`updateChannel` Gradle property (`update_channel` string resource, read by
`AppUpdater.getInstallInfo()`), and its updater only reads its own channel's tags, so normal phones
see only stable releases and vivo/iQOO phones see only vivo releases. The admin app checks the
latest non-prerelease release of its channel after sign-in, on returning to the foreground and
every 30 minutes (cached for 10 minutes), compares `versionName` numerically, and offers the
update. On Android, the local `AppUpdater` Capacitor plugin downloads the APK into app cache and
shows progress. Standard APKs ask for the **Install unknown apps** permission when needed and open
Android's package installer through the app's FileProvider; vivo/iQOO APKs commit the APK through
`PackageInstaller.Session` and fall back to saving it in public Downloads. The installed app stays
on the same beta signing key (SHA-1 `41:5A:50:D4:FA:B0:C5:64:3D:58:06:5F:E6:18:EC:D0:14:E2:CD:85`)
so updates install over older builds and FCM keeps working. See
[docs/android-app.md](docs/android-app.md#in-app-updates) and
[docs/deployment.md](docs/deployment.md#android-artifact).

### Paper Dash boot sequence

On launch the app hides the interface with `html.is-booting` and shows the Paper Dash loading
stage:

- A paper boat sails across paper waves toward a lighthouse island, drawn on a canvas by
  `src/features/boot/` (ported from the Paper Dash v6 design).
- Header lockup: round EI mark, "EI Admin" and "Engineering India · RBU Nagpur", with a title
  ("Setting sail"), a rotating line of EI humour and a percentage progress bar.
- Progress is driven by real readiness: `startBootProgress()` eases from 7% toward 92% while the
  session and first view load, and `finishBoot()` sends it to 100% after waiting briefly for web
  fonts (capped at 450 ms). The boat lands with paper confetti, `paperdash:done` fires, and the app
  reveals with a clean handoff to `html.is-ready`. A failsafe timer still reveals the app if
  requestAnimationFrame is throttled.
- Performance: blurred paper shadows, clip shapes and patterns are pre-rendered once into sprites;
  sky and film grain are cached layers; waves are flat gradient fills. An adaptive controller
  adjusts render quality between 0.45 and 0.86 and caps DPR at 2.5 to hold the display refresh rate
  (60 Hz and 120 Hz panels). Stats are exposed at `window.__EI_BOOT_STATS__`. The loop is stopped
  after the reveal so no battery is spent behind the app.
- On Android the native splash (`androidx.core:core-splashscreen`) shows the paper field and round
  mark, then hands off on the first frame to the WebView boot stage on the same paper tone. The
  Android app also exposes `window.EIBoot.setPaperUi()` to switch system-bar icon appearance when
  the paper UI appears.
- `MainActivity.java` enables edge-to-edge with explicit `SystemBarStyle.light(Color.TRANSPARENT,
  Color.TRANSPARENT)` so Android 15+ and dark-mode phones keep dark status-bar icons, reapplying
  the light bars after startup, and requests the highest supported refresh rate at the current
  resolution on launch and on resume.

### Android app facts

- App ID `in.rbu.eiadmin`, app name `EI Admin`, namespace `in.rbu.eiadmin`.
- Version: `versionCode 10`, `versionName "1.9"`. Published at
  `https://github.com/shounakjoshi88-a11y/rbu-nagpur-engineering-India/releases`.
- `minSdkVersion 26` (Android 8.0), `targetSdkVersion 36`, `compileSdkVersion 37`.
- Tested end-to-end on Android 9 (API 28) and Android 16 (API 36, Realme RMX5004, 1080x2400,
  120 Hz). Install and test builds only into the EI Admin app on the user's phone.
- Capacitor config: `webDir: "dist"`, `androidScheme: "http"`, `cleartext: false`.
  `network_security_config.xml` permits cleartext only for loopback hosts so local development
  can reach `http://127.0.0.1`; production uses `VITE_API_URL=https://rbu-nagpur-api.vercel.app`
  over HTTPS.
- Plugins registered: `@capacitor/android`, `@capacitor/app`, `@capacitor/browser`,
  `@capacitor/camera`, `@capacitor/local-notifications`, `@capacitor/push-notifications`,
  `@capacitor/core`.
- Vite build target is `es2017` for older Android WebViews.
- Deep-link intent filter in `AndroidManifest.xml`:
  `scheme="in.rbu.eiadmin"`, `host="auth-callback"` with `VIEW`, `DEFAULT` and `BROWSABLE`.
- Manifest permissions: `INTERNET`, `POST_NOTIFICATIONS`, `VIBRATE`, `WAKE_LOCK`,
  `REQUEST_INSTALL_PACKAGES`.
- FCM defaults: notification icon `@drawable/ic_stat_ei`, accent `@color/notification_accent`
  (`#92432e`), default channel `approvals`.
- Brand assets: adaptive launcher icons, round icons, splash PNGs for all densities and both
  orientations, monochrome status-bar icon and `google-services.json` (gitignored, present locally
  for project `ei-admin-c3781`).

### Building the Android app

```powershell
cd frontend/admin
$env:VITE_API_URL = "https://rbu-nagpur-api.vercel.app"
npm run build
npx cap sync android
$env:JAVA_HOME = "C:\Users\shoun\AppData\Local\Temp\opencode\jdk21\jdk-21.0.13.1+2"
cd android
./gradlew.bat assembleDebug --console=plain --no-daemon --max-workers=2 `
  "-Dorg.gradle.jvmargs=-Xmx768m -XX:MaxMetaspaceSize=384m -XX:ReservedCodeCacheSize=128m" `
  "-Pkotlin.compiler.execution.strategy=in-process"
```

The debug APK is at `frontend/admin/android/app/build/outputs/apk/debug/app-debug.apk`. The
distributed signed release is built and published to GitHub Releases with:

```powershell
pwsh -File scripts\release-android.ps1 -Notes "What changed in this release."
```

The script builds the web bundle once, then builds and publishes both channel APKs:
`android-v<versionName>` (stable, all normal phones, marked GitHub Latest, copied to `EI-Admin.apk`
at the repository root, gitignored) and `android-<versionName>-vivo` (vivo/iQOO only, not marked
Latest). It verifies the push state before creating each release and refuses to overwrite existing
tags. Release minification is enabled with ProGuard defaults; the beta keystore and
`android/keystore.properties` stay out of git. See
[docs/android-app.md](docs/android-app.md#release-build) and
[docs/deployment.md](docs/deployment.md#android-artifact) for signing and verification.

## Tech stack and languages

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
| **TypeScript** | Admin app (`frontend/admin/src`), Fastify backend (`backend/src`), Vite configs and the shared site shell generator (`frontend/web/src/components/layout/shell.ts`) |
| **JavaScript** | Public site interactivity: timeline motion with growing roots (`src/motion.js`), dynamic Supabase feeds (`public/dynamic.js`), mobile navigation (`public/js/site.js`), image upscaling (`public/upscale.js`), theme experiments (`public/theme-flag.js`, `public/tree-bg.js`), Three.js leaf projection (`src/wind.js`) |
| **HTML5** | The six public pages (Home, About, Events, Team, Contact, Join us) plus the `/butterfly/` experiment |
| **CSS3** | Editorial design system (`site.css` with `styles/site/` modules, `story.css`), admin app styles (`admin.css` with `styles/` modules), generated-art presentation |
| **SQL** | Postgres schema, Row Level Security policies, triggers, RPCs and storage policies (`supabase/migrations/`) |
| **Java** | Capacitor Android shell under `frontend/admin/android/`, including `MainActivity.java` system-bar and refresh-rate logic |

### Stack

| Layer | Technology | Role in this repo |
|---|---|---|
| <img src="https://cdn.jsdelivr.net/gh/devicons/devicon/icons/vite/vite-original.svg" width="28" height="28" alt="Vite" /> | **Vite 8** | Builds the public site and the admin PWA; renders the shared header/footer shell into every page at build time |
| <picture><source media="(prefers-color-scheme: dark)" srcset="https://cdn.simpleicons.org/threedotjs/ffffff" /><img src="https://cdn.jsdelivr.net/gh/devicons/devicon/icons/threejs/threejs-original.svg" width="28" height="28" alt="Three.js" /></picture> | **Three.js** | Deferred falling-leaves effect in the hero and the `/butterfly/` studio; loads only when visible, stops when paused, offscreen or hidden |
| <img src="https://cdn.jsdelivr.net/gh/devicons/devicon/icons/fastify/fastify-original.svg" width="28" height="28" alt="Fastify" /> | **Fastify 5 + TypeScript** | API: JWT verification, allowlist and ban checks, RBAC guards, content CRUD, approval queue, invites, bans, notifications, device tokens, audit log |
| <img src="https://cdn.jsdelivr.net/gh/devicons/devicon/icons/supabase/supabase-original.svg" width="28" height="28" alt="Supabase" /> | **Supabase** | Postgres database, Google OAuth via Supabase Auth, and Storage, accessed via `@supabase/supabase-js`, never with a service-role key |
| <img src="https://cdn.jsdelivr.net/gh/devicons/devicon/icons/postgresql/postgresql-original.svg" width="28" height="28" alt="PostgreSQL" /> | **PostgreSQL** | Content, approvals, juniors, invites, bans, notifications, device tokens, audit logs, protected by RLS and triggers |
| <img src="https://cdn.jsdelivr.net/gh/devicons/devicon/icons/capacitor/capacitor-original.svg" width="28" height="28" alt="Capacitor" /> | **Capacitor 9** | Wraps the admin PWA as EI Admin (`in.rbu.eiadmin`, minSdk 26) with native camera picker, browser, app deep links, local notifications and push |
| <img src="https://cdn.jsdelivr.net/gh/devicons/devicon/icons/android/android-original.svg" width="28" height="28" alt="Android" /> | **Android** | Runs on Android 8.0+ (tested on Android 9 / API 28 and Android 16 / API 36) |
| <img src="https://cdn.jsdelivr.net/gh/devicons/devicon/icons/firebase/firebase-plain.svg" width="28" height="28" alt="Firebase" /> | **Firebase Cloud Messaging (Spark)** | Background and closed-app push notifications via FCM HTTP v1 with a service account |
| <img src="https://cdn.jsdelivr.net/gh/devicons/devicon/icons/nodejs/nodejs-original.svg" width="28" height="28" alt="Node.js" /> | **Node.js** | Backend runtime locally (`tsx watch src/server.ts`) and artwork generation (`npm run art`) |
| <picture><source media="(prefers-color-scheme: dark)" srcset="https://cdn.simpleicons.org/vercel/ffffff" /><img src="https://cdn.jsdelivr.net/gh/devicons/devicon/icons/vercel/vercel-original.svg" width="28" height="28" alt="Vercel" /></picture> | **Vercel** | Hosting for all three apps (CDN static site, PWA, serverless API) on free tiers |
| <picture><source media="(prefers-color-scheme: dark)" srcset="https://cdn.simpleicons.org/github/ffffff" /><img src="https://cdn.jsdelivr.net/gh/devicons/devicon/icons/github/github-original.svg" width="28" height="28" alt="GitHub" /></picture> | **GitHub** | Repository, pull requests, branch protection, Pages history |
| <img src="https://cdn.jsdelivr.net/gh/devicons/devicon/icons/npm/npm-original.svg" width="28" height="28" alt="npm" /> | **npm** | Package management; each app installs and builds independently |
| <picture><source media="(prefers-color-scheme: dark)" srcset="https://cdn.simpleicons.org/prisma/ffffff" /><img src="https://cdn.jsdelivr.net/gh/devicons/devicon/icons/prisma/prisma-original.svg" width="28" height="28" alt="Prisma" /></picture> | **Prisma** | Schema reference under `backend/prisma/` (runtime uses PostgREST via supabase-js) |

## Repository layout

~~~text
backend/                      Fastify 5 + TypeScript API
  src/app.ts                  app wiring: helmet, rate limit, CORS, error handler, route registration
  src/server.ts               local Node server entry
  src/config/env.ts           env loading (SUPABASE_URL, SUPABASE_ANON_KEY, ADMIN_ORIGIN, FCM_SERVICE_ACCOUNT, ...)
  src/middleware/auth.ts      authenticate (JWT + identity eligibility + ban), requireRole, staffOnly, ownerOnly
  src/services/               supabase clients (anon / user JWT), audit + deploy hook, notify, push (FCM HTTP v1)
  src/modules/                public.ts, content/, juniors.ts, approvals/, users/, auth/,
                              notifications.ts, devices.ts, audit.ts
  src/utils/http.ts           error mapping, validation helpers, slugify, constants
  api/index.ts                Vercel serverless entry
  prisma/                     schema reference only
frontend/
  web/                        public site (see frontend/web/README.md)
    index.html, about.html, events.html, team.html, contact.html, join.html
    src/components/layout/shell.ts   build-time header/footer
    src/motion.js, src/wind.js       growing-root timeline, deferred Three.js leaves
    public/js/                       site.js, contact.js, index.js
    public/dynamic.js, upscale.js    live Supabase directory, client-side image enhancement
    public/site.css, styles/site/    public site stylesheet entry and ordered modules
    public/theme-flag.js, tree-bg.js dot-matrix art experiments
    public/art/, public/media/       SVG artwork and photography
    public/butterfly/                standalone Three.js experiment
    scripts/illustrate.mjs           seeded banyan artwork generator
  admin/                      admin PWA + Android app
    src/main.ts, src/init.ts  entry point and startup wiring
    src/config.ts, state.ts   env constants, shared mutable state
    src/router.ts             renderer registry (pages register through the shell)
    src/features/             auth, boot (Paper Dash), images, notifications, updater
    src/pages/                one render module per tab and auth screen
    src/components/           layout shell/topbar and UI avatar/icons
    src/lib/                  API client, DOM/format helpers, platform check, Supabase client
    src/types/                shared TypeScript types
    src/admin.css, styles/    admin visual system (entry sheet plus ordered modules)
    public/                   icons, marks, fonts, manifest, banyan art
    android/                  Capacitor Android project (MainActivity, manifest, resources)
    capacitor.config.ts, vercel.json, vite.config.ts
  shared/                     reserved for shared types/client (currently scaffolding)
supabase/migrations/          ordered SQL migrations: source of truth for the live DB
docs/                         detailed documentation (architecture, auth, API, database, apps, deployment, ops)
resources/                    source PDFs (gitignored; contain personal phone numbers; never publish)
skills/                       design skill notes used for the site's visual system
~~~

## Documentation

| Document | What it covers |
|---|---|
| [docs/README.md](docs/README.md) | Documentation index and reading order |
| [docs/architecture.md](docs/architecture.md) | System components, request flows, data flows, design principles, cost model and failure modes |
| [docs/authentication.md](docs/authentication.md) | Google OAuth setup, private allowlist guard, web GIS ID-token flow and PKCE fallback, Android Credential Manager and Custom Tab fallback flow, invites, bans, troubleshooting |
| [docs/api.md](docs/api.md) | Complete HTTP API reference: every endpoint, auth level, validation, responses, errors, rate limits and examples |
| [docs/database.md](docs/database.md) | Tables, enums, constraints, indexes, triggers, functions, RPCs, grants, RLS policies, storage policies, migrations and recovery notes |
| [docs/admin-app.md](docs/admin-app.md) | Admin PWA screens, submission rules, image pipeline, notifications, Paper Dash boot, styling, accessibility and PWA details |
| [docs/android-app.md](docs/android-app.md) | Android project structure, Capacitor plugins, OAuth deep link, system bars, refresh rate, notifications, FCM, build and release steps |
| [docs/website.md](docs/website.md) | Public pages, build shell, live feeds, motion and art scripts, image upscaling, fonts, credits, CSP and accessibility |
| [docs/deployment.md](docs/deployment.md) | Vercel projects, root directories, Ignored Build Steps, environment variables, Supabase and Google Cloud setup, Firebase setup, branch protection and verification checklist |
| [docs/local-development.md](docs/local-development.md) | Prerequisites, setup for each app, environment files, commands, testing approach and common issues |
| [docs/operations.md](docs/operations.md) | Day-to-day runbook: inviting admins, submitting and approving, banning, publishing, notifications, account recovery, monitoring, backups and known limitations |
| [frontend/web/README.md](frontend/web/README.md) | Website-specific notes, artwork credits, editorial sources |
| [backend/README.md](backend/README.md) | Backend folder guide |
| [frontend/admin/README.md](frontend/admin/README.md) | Admin app folder guide |

## Local development

Prerequisites: Node.js 22+ with npm, Git, and optionally JDK 21 and Android SDK for the Android
build. Each app installs and builds independently.

### Backend

```powershell
cd backend
Copy-Item .env.example .env   # set SUPABASE_URL, SUPABASE_ANON_KEY, ADMIN_ORIGIN, PORT, optional FCM_SERVICE_ACCOUNT
npm install
npm run dev                   # tsx watch src/server.ts (PORT from .env, e.g. 3100)
npm run typecheck             # tsc --noEmit
npm run build                 # tsc -p tsconfig.json
```

The backend needs only the Supabase URL and publishable (`anon`/publishable) key. Never add a
service-role key.

### Public website

```powershell
cd frontend/web
npm ci
npm run dev                   # Vite dev server
npm run build                 # production build to dist/
npm run preview               # check the production build locally
npm run art                   # regenerate banyan artwork (optional)
```

`frontend/web/public/site-config.js` already points at the live Supabase project with the
publishable key, so live published content appears in local development too.

### Admin app (web)

```powershell
cd frontend/admin
npm install
$env:VITE_API_URL = "http://localhost:3100"
npm run dev -- --port 5174 --host 127.0.0.1
npm run build                 # tsc --noEmit && vite build
```

For local web OAuth, `http://localhost:5173/**` is in the recommended Supabase redirect URLs. Run
the dev server on port 5173 or add your port to the Supabase redirect allowlist.

### Android app

Follow the build block in [Admin app and Android app](#admin-app-and-android-app), then install on
a connected device with ADB:

```powershell
& "D:\Android\Sdk\platform-tools\adb.exe" install -r frontend\admin\android\app\build\outputs\apk\debug\app-debug.apk
```

Full setup and troubleshooting are in [docs/local-development.md](docs/local-development.md) and
[docs/android-app.md](docs/android-app.md).

## Environment variables

### Backend (`backend/.env`)

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `SUPABASE_URL` | Yes | - | Supabase project URL, `https://oyqaczokmcryycxbwjia.supabase.co` |
| `SUPABASE_ANON_KEY` | Yes | - | Publishable/anon key used for public reads and user-scoped PostgREST clients |
| `ADMIN_ORIGIN` | No | `http://localhost:5174,http://localhost,https://localhost` | Comma-separated CORS allowlist for admin origins; production includes `https://rbu-nagpur-admin.vercel.app` |
| `PORT` | No | `3000` | Local server port |
| `HOST` | No | `0.0.0.0` | Local bind host |
| `NODE_ENV` | No | `development` | Environment name |
| `TRUST_PROXY` | No | `false` | Fastify `trustProxy` setting (`true` in Vercel deployment) |
| `FCM_SERVICE_ACCOUNT` | No | empty | Full Firebase service-account JSON for FCM HTTP v1. Empty disables push while keeping in-app notifications |
| `VERCEL_DEPLOY_HOOK_URL` | No | empty | Optional deploy hook called after approval (`notifyPublish`) |
| `DATABASE_URL`, `DIRECT_URL` | No | - | Pooled and direct Postgres URLs for Prisma or SQL tooling only; not used at runtime |

### Admin app (`frontend/admin`)

| Variable | Required in production | Default | Purpose |
|---|---|---|---|
| `VITE_API_URL` | Yes | `http://127.0.0.1:3100` | Fastify API base URL; production and APK use `https://rbu-nagpur-api.vercel.app` |
| `VITE_SUPABASE_URL` | No | `https://oyqaczokmcryycxbwjia.supabase.co` | Supabase project URL override |
| `VITE_SUPABASE_ANON_KEY` | No | publishable key | Supabase publishable key override |

### Public website

No environment variables are needed. `frontend/web/public/site-config.js` holds the Supabase URL
and publishable key.

## Database

Supabase free project `oyqaczokmcryycxbwjia`, region `ap-south-1`, cost $0/month. Migrations in
`supabase/migrations/` are applied in order and are the source of truth for the live database:

| # | Migration | Summary |
|---|---|---|
| 1 | `20261211040000_create_core_schema.sql` | Enums `user_role`, `content_status`, `approval_decision`; tables `profiles`, `events`, `posts`, `juniors`, `approvals`, `audit_logs`; indexes; `set_updated_at`, `handle_new_user`, `current_user_role`, `guard_role_change`; initial RLS and grants |
| 2 | `20261211043000_add_team_members_and_write_policies.sql` | `team_members` table; role-scoped write policies for content, juniors, approvals, profiles; owner-only deletes; audit insert policy |
| 3 | `20261211050000_add_notifications_and_invites.sql` | `notifications` and `invites` tables; owner-only invite policies; first `accept_invite` security-definer RPC |
| 4 | `20261211060000_add_image_pipeline.sql` | Thumbnail columns; public-read `content-images` storage bucket and policies |
| 5 | `20261211070000_security_hardening.sql` | `guard_status_change` triggers; notification insert restriction; bucket size/MIME limits; `<uid>/` folder storage policies; EXECUTE revokes |
| 6 | `20261211080000_deep_audit_fixes.sql` | GUC-based invite grant; atomic invite claim; profile email/id guard; content freeze guards; audit actor email forcing; policy tightening; notification type CHECK; image URL shape CHECKs; least-privilege grants; `cancel_pending_approval` |
| 7 | `20261216090000_add_device_tokens.sql` | `device_tokens` table and own/staff policies for FCM push |
| 8 | `20261217090000_auth_domain_guard.sql` | Eligibility guard: `is_allowed_email`, `auth.users` trigger, `bans`, old `owner_emails`, `is_allowed_user`, `is_owner`, gated `current_user_role`, `api_identity`, `ban_user`, `unban_user`, `list_bans`, invite email check, updated `accept_invite`, restrictive `allowed users only` RLS on all 10 app tables and `storage.objects` |
| 9 | `20261218090000_security_audit_fixes.sql` | Security audit fixes: revoke `anon` grants on `device_tokens`; strip `TRUNCATE`/`REFERENCES`/`TRIGGER`; revoke default privileges for future `public` objects; scope `juniors_update_staff` to owner or creator; staff-only audit inserts; tighter `notifications_insert` recipients; revoke client execute on `is_allowed_email` |
| 10 | `20261218100000_private_allowlist.sql` | Private schema `private.auth_config` and `private.owner_emails` (values seeded out of band); `is_allowed_email` reads private config; generic auth/invite errors; `invites_validate_email` trigger replaces CHECK; last-owner-safe `guard_role_change`; atomic `submit_subject`, `decide_approval`, `register_junior` and `register_device_token` RPCs; auto-clear pending approvals; anon team_members column grants; drops `public.owner_emails` and `cancel_pending_approval` |
| 11 | `20261218110000_device_token_guard.sql` | `register_device_token` rejects a token already linked to another account instead of reassigning it |

Full details, including every column, policy expression and trigger behavior, are in
[docs/database.md](docs/database.md).

Free-tier caveats: the Supabase free project pauses after about one week without activity (limits
are 500 MB database, 1 GB storage, 5 GB bandwidth). Vercel serverless functions can cold-start.
Keep-alive pings or a paid tier remove both. At the time of writing, the `events` table has 0 rows
and `invites` has 0 rows.

## Deployment notes

- All three Vercel projects are connected to this repo with Root Directory set to the monorepo
  subfolder (`frontend/web`, `frontend/admin`, `backend`), so pushes auto-deploy.
- Each project has an Ignored Build Step command that skips its build when the pushed commits did
  not touch its subfolder, so a README-only push shows green "ignored" statuses instead of
  rebuilding all three apps. Manual deploy from a subfolder still works with
  `npx --yes vercel --prod --yes`.
- `main` is protected: it requires three Vercel checks and one approval, blocks force pushes and
  deletions, and allows the Owner to bypass with `remote: Bypassed rule violations` when needed.
  Git Fork Protection is disabled on all three projects.
- API rewrites send `/` and all paths to `api/index.ts` with `maxDuration: 60` and
  `installCommand: npm install --include=dev`. The root route returns service metadata and `/health`
  returns `{"ok":true,"service":"rbu-nagpur-engineering-india-api"}`.
- Full deployment guide, OAuth setup, Firebase setup and verification checklist:
  [docs/deployment.md](docs/deployment.md).

## Team

Engineering India is a national student network (founded 2010; eight colleges, 350+
coordinators). This is the **RBU Nagpur chapter** team. The public-facing roster with photos and
flip cards lives on the [Team page](https://rbu-nagpur-engineering-india.vercel.app/team.html).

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
| <img src="frontend/web/public/media/team/shounak-joshi.webp" width="72" alt="Shounak Joshi" /> | **Shounak Joshi** ([@shounakjoshi88-a11y](https://github.com/shounakjoshi88-a11y)) | Owner: architecture, backend, database, security hardening, Google OAuth sign-in, notifications, deployments, Android app, loading screen and frontend redesigns. Authored PRs #1 and #2 |
| <img src="frontend/web/public/media/team/arpit-gupta.webp" width="72" alt="Arpit Gupta" /> | **Arpit Gupta** ([@guptajiengineer](https://github.com/guptajiengineer)) | Collaborator: shared his GitHub account and Codex (GPT-6.3 Astra) access, which made PRs #1 and #2 possible |
| <img src="frontend/web/public/media/team/trisha-thepale.webp" width="72" alt="Trisha Thepale" /> | **Trisha Thepale** ([@trisha10-ui](https://github.com/trisha10-ui)) | Website contributor: PR #3 Open Graph link preview tags, PR #4 floating back-to-top button, PR #6 team page year grouping, social icon links and card styling, and PR #7 updated General Secretary and Associate Secretary positions |
| <img src="frontend/web/public/media/team/richa-chandak.webp" width="72" alt="Richa Chandak" /> | **Richa Chandak** ([@Richa220106](https://github.com/Richa220106)) | Website contributor: PR #5 Past and Upcoming event options on the Events page, including layout, JavaScript filtering and CSS styling |

> **Note on PR authorship:** PRs #1 and #2 appear under `@guptajiengineer` on GitHub because that
> is the account they were opened from. The code itself was written by Shounak Joshi, working
> through Arpit's account using the Codex access Arpit had provided. GitHub's contributor count
> therefore links those commits to `@guptajiengineer`; the authorship is credited correctly here.
> PRs #3, #4, #6 and #7 were opened from `@trisha10-ui` by Trisha Thepale. PR #5 was opened from
> `@Richa220106` by Richa Chandak. Their changes are documented below and in
> [docs/website.md](docs/website.md#contributor-changes).

### Contributed changes (PRs #3 to #7)

| PR | Contributor | Merged | Change |
|---|---|---|---|
| #3 | Trisha Thepale ([@trisha10-ui](https://github.com/trisha10-ui)) | 2026-12-14 | Added Open Graph and Twitter preview metadata to all six public pages: `about.html`, `contact.html`, `events.html`, `index.html`, `join.html` and `team.html` |
| #4 | Trisha Thepale ([@trisha10-ui](https://github.com/trisha10-ui)) | 2026-12-15 | Added a floating `.to-top` button to the shared footer in `src/components/layout/shell.ts`, scroll reveal and smooth/instant scroll logic in `public/js/site.js`, and styles in `public/site.css`. Kept the existing footer back-to-top link |
| #5 | Richa Chandak ([@Richa220106](https://github.com/Richa220106)) | 2026-12-15 | Added Past events and Upcoming events options to `events.html`, updated the Events layout in `public/story.css`, and updated `public/dynamic.js` so the event list filters by timeframe |
| #6 | Trisha Thepale ([@trisha10-ui](https://github.com/trisha10-ui)) | 2026-12-16 | Reorganised `team.html` into Faculty coordinator, Leading positions (3rd year), Coordinators (2nd year), Mentors (4th year) and Alumni; added domain labels, updated office bearers, moved Bhushan Madankar to Alumni, added Instagram and LinkedIn icon links on every card (placeholder `href="#"` pending real URLs), replaced "Get in touch" buttons with social icons, added frosted-glass cards and a rounded detail dialog, and made `dynamic.js` search and filters work across groups while hiding empty groups |
| #7 | Trisha Thepale ([@trisha10-ui](https://github.com/trisha10-ui)) | 2026-12-17 | Updated `team.html` positions: Aliasgher Husain and Uday Kasare as General Secretary, and Samiksha Shukla and Swanandi Kayarkar as Associate Secretary |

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

## History

- **2026-12-10:** Architecture decisions approved (Fastify + Supabase, no-login public site,
  Owner-approval publishing).
- **2026-12-11:** System built end-to-end: schema/RLS, API, admin PWA, image pipeline; six-agent
  security audit and remediation; deployed to Vercel; Android APK built and tested on a real
  Android 9 phone (submit, approve, publish). Migrations 1 to 6 applied.
- **2026-12-12:** PR #1: banyan scroll-timeline redesign of the public site and admin sidebar
  redesign. PR #2: ivory editorial recompose with generated ink-banyan artwork, self-hosted
  Newsreader/Geist, shared Vite shell nav/footer and deferred Three.js leaves. Both PRs were
  authored by Shounak Joshi through Arpit Gupta's GitHub account (`@guptajiengineer`), using Codex
  (GPT-6.3 Astra) access provided by Arpit. Roots upgraded from a fade reveal to a scroll-driven
  "growing" draw-on animation.
- **2026-12-13 to 2026-12-15:** About, Contact, Team and Join redesigns; mobile root and junction
  fixes; full-width chapter track; events festival SVG; brand assets (PWA icons, manifest, marks,
  Android launchers, adaptive icons, notification icon and 11 splash PNGs); admin overhaul; public
  image upscaling. Module 1 theory interactions and embedded tests filled but not submitted.
- **2026-12-14:** PR #3 by Trisha Thepale (`@trisha10-ui`): added Open Graph link preview tags to
  all six public pages.
- **2026-12-15:** PR #4 by Trisha Thepale (`@trisha10-ui`): added the floating back-to-top button
  with shared footer markup, scroll-aware JavaScript and CSS. PR #5 by Richa Chandak
  (`@Richa220106`): added Past and Upcoming event filters to the Events page with matching
  JavaScript and CSS changes.
- **2026-12-16:** PR #6 by Trisha Thepale (`@trisha10-ui`): grouped the Team page by year and role
  group, added social icon links and card styling, moved Bhushan Madankar to Alumni, and updated
  search and filter handling across groups. Paper Dash loading screen ported into EI Admin
  (version 1.3), then rewritten for 120 Hz with adaptive resolution (`2d49f13`). Device tokens
  migration added for FCM push.
- **2026-12-17:** PR #7 by Trisha Thepale (`@trisha10-ui`): updated Aliasgher Husain and Uday Kasare
  to General Secretary and Samiksha Shukla and Swanandi Kayarkar to Associate Secretary. Google
  OAuth sign-in restricted to allowlisted accounts. Migration 8 applied live: owner bootstrap and
  eligibility checks added, restrictive RLS on all tables and storage, ban system added. Backend
  eligibility middleware and ban endpoints, admin Google-only PKCE sign-in, Android
  Custom Tab plus deep link, simplified copy, lower mobile login card and dismissible pending
    invites shipped (`7fa2440`, `1b0ba44`); Android 1.6 (versionCode 7) adds the signed-in user's
  Google profile photo to the top bar and Account card. Debug APK verified on a
  Realme RMX5004 running Android 16. Dedicated `EI Admin` Google OAuth client created (Web
  application, redirect URI only, no JavaScript origins), Supabase Google provider enabled with
  its client ID and secret, and the authorize endpoint verified to return 302 to Google. Detailed
  documentation expansion shipped (`3427132`). Android API calls switched to Capacitor native HTTP
  to bypass WebView CORS preflight (`f5d1df2`), profile photo support shipped (`931f58b`), and the
  API CORS allowlist fixed for `PATCH` and `DELETE` (`2e0feb8`). Android 1.8 (versionCode 9) adds
  GitHub Releases distribution and the in-app update system (update pill, local notification,
  Account version card, native APK downloader and package installer handoff), signed with the
  beta keystore that preserves the upgrade path and Firebase SHA-1. Android 1.9 (versionCode 10)
  ships the private-allowlist-aware client and the migration 10/11 security fixes.
- **2026-12-18:** Full-stack security audit fixes. Migration 9 applied live (revoked `device_tokens`
  anon grants, stripped `TRUNCATE`/`REFERENCES`/`TRIGGER`, revoked future-object defaults, scoped
  junior updates to owner or creator, staff-only audit inserts, tighter notification recipients,
  revoked client execute on `is_allowed_email`). API ownership checks added on `PATCH
  /juniors/:id` and `POST /juniors/:id/submit`. Admin CSP tightened (localhost origins removed,
  HSTS added) and the same CSP injected into the Android build. Android `allowBackup` disabled,
  backups/device transfer excluded, FileProvider narrowed to `updates/`, cleartext limited to
  loopback hosts. The previous owner account and its rows were removed. Later that day migration
  10 moved the allowlist and Owner bootstrap into the private schema with out-of-band values and
  added atomic submission/approval RPCs; migration 11 blocked device-token reassignment. The
  client, API and docs were stripped of every allowlist hint. Only eligible accounts remain in
  `auth.users`. Later that day the web admin sign-in added Google Identity Services ID tokens with
  the branded button overlay and PKCE fallback, the admin CSP allowed the GIS origins, the `EI
  Admin` OAuth client gained the production Authorized JavaScript origin, and stale auth error
  flashes now clear when a session is present or established.

## Roadmap and open tasks

- **Google OAuth end-to-end verification:** the dedicated `EI Admin` Google OAuth client is
  created, its Authorized JavaScript origins include `https://rbu-nagpur-admin.vercel.app`, and
  the EI Supabase Google provider is enabled with its client ID and secret. The authorize endpoint
  returns 302 to Google. Remaining checks: sign in as the Owner on web and Android, verify
  ineligible-account rejection, ban/unban, invite acceptance and cold-launch push.
- **Admin UX polish:** continue mobile polish on forms, tables and notifications; verify spring
  interaction feel across Android 9 and Android 16 devices.
- **Backend hardening and optimization:** review query efficiency, rate-limit tuning and audit
  coverage as usage grows.
- **Account and operational hardening:** add a break-glass second owner, uptime monitoring and
  backup/restore drill; keep Supabase active on the free tier with a lightweight keep-alive or
  upgrade if the chapter needs guaranteed uptime.
- **Website content:** fill team card Instagram/LinkedIn links that are still placeholders
  (`href="#"`), add a card and photo for Varad Aranke, and confirm the eight-college roster only
  when a reliable published source exists (do not invent data).
- **Shared package:** move shared types and API client helpers into `frontend/shared` when both
  apps need them.

## License and data handling

No open-source license file exists yet. This is a chapter project; all rights reserved by the
chapter. Personal data in `resources/` (phone numbers in roster PDFs) is gitignored and must never
be published. The `juniors` table contains candidate personal data (name, email, phone, college,
year, branch, interests) and is readable only by the Owner and the registering admin through RLS.
Follow the chapter's data-handling and consent practices when exporting or sharing any roster data.
