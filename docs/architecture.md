# Architecture

This document explains the parts of the Engineering India RBU system, how they interact, why the
architecture is shaped this way, and where the security and failure boundaries are.

## Goals and constraints

The system was designed around these constraints:

1. **Zero running cost.** Everything must fit free tiers: Vercel Hobby for three deployments,
   Supabase Free for Postgres, Auth and Storage, and Firebase Spark for FCM.
2. **No public login.** Visitors browse the website with no account. Admin and Owner functions live
   in a separate app and are never exposed on the public site.
3. **Strict allowlist access.** Only Google accounts that pass the private database allowlist
   may use EI Admin. The rule must be enforced server-side and in the database, never only in the
   UI, and the client, API and docs never reveal the rule.
4. **No privileged server key.** The backend must not hold a Supabase service-role key. Every query
   runs with the user's JWT (or anon for public reads) and is bounded by Row Level Security.
5. **Phone-first operations.** Admins mostly work from phones. The admin app is a mobile-first PWA
   and an Android app with native image picking and reliable notifications.
6. **Instant publishing.** Approval publishes content immediately without rebuilding the static
   site.
7. **Older devices supported.** The Android app runs on Android 8.0+ and has been tested on Android
   9 (API 28) and Android 16 (API 36), including older WebViews.
8. **Editorial public identity.** The public site is a custom editorial design with hand-coded
   artwork, motion and self-hosted fonts, not a stock template.

## Component diagram

```mermaid
flowchart TB
    subgraph Clients["Clients"]
        V["Public visitor<br/>browser, no login"]
        A["Admin / Owner<br/>browser PWA"]
        N["Admin / Owner<br/>EI Admin Android app"]
    end

    subgraph Vercel["Vercel (free tier)"]
        WEB["Public website<br/>static Vite build<br/>CDN"]
        ADM["Admin PWA<br/>static Vite build<br/>CDN"]
        API["Fastify API<br/>Node serverless function"]
    end

    subgraph Supabase["Supabase project oyqaczokmcryycxbwjia (ap-south-1, free)"]
        AUTH["Auth<br/>Google provider<br/>ID token + PKCE"]
        PG[("PostgreSQL<br/>RLS + triggers + RPCs")]
        ST[("Storage<br/>content-images bucket")]
    end

    subgraph Google["Google and Firebase"]
        GID["Google Identity"]
        FCM["Firebase Cloud Messaging<br/>project ei-admin-c3781"]
    end

    V --> WEB
    WEB -->|"publishable key<br/>published rows only"| PG
    WEB -->|"public object URLs"| ST

    A --> ADM
    N -->|"bundled web assets"| ADM
    A -->|"GIS ID token / PKCE fallback"| AUTH
    A -->|"GIS account chooser"| GID
    N -->|"Custom Tab + deep link"| AUTH
    AUTH <--> GID
    AUTH --> PG
    AUTH -.->|"JWT"| A
    AUTH -.->|"JWT"| N
    A -->|"Bearer JWT"| API
    N -->|"Bearer JWT"| API
    API -->|"user JWT to PostgREST"| PG
    API -->|"uploads / deletes"| ST
    API -->|"HTTPS FCM v1"| FCM
    FCM -->|"notification messages"| N
    API -->|"anon key public reads"| PG
```

## Components

### Public website (`frontend/web`)

- Static multi-page site built by Vite 8. Six pages: `index.html`, `about.html`, `events.html`,
  `team.html`, `contact.html`, `join.html`. A standalone `/butterfly/` experiment lives in
  `public/butterfly/`.
- A Vite `transformIndexHtml` plugin injects the shared header and footer from
  `src/components/layout/shell.ts` into every page at build time.
- Client-side JavaScript enhances the archive and roster with live Supabase data
  (`public/dynamic.js`), motion and scroll-driven roots (`src/motion.js`), optional leaf animation
  with Three.js (`src/wind.js`), image upscaling (`public/upscale.js`) and optional theme scripts
  (`public/theme-flag.js`, `public/tree-bg.js`).
- `public/site.css` is a small entry sheet that imports ordered modules from
  `public/styles/site/`, keeping the shared styles readable without changing the page links.
- No client secret. The publishable key in `public/site-config.js` is safe to expose because RLS
  limits the `anon` role to published rows and public image reads.
- Hosted at `https://rbu-nagpur-engineering-india.vercel.app` with a strict CSP header.

### Admin PWA (`frontend/admin`)

- Single-page TypeScript app built by Vite 8 with `target: "es2017"` for older Android WebViews.
- In-app updates: checks the public GitHub Releases API for the newest `android-v*` release with an
  APK, compares `versionName`, and surfaces a bottom update pill, a one-time local notification and
  an Account version card. On Android the native updater downloads and opens the package installer.
- No UI framework: page modules under `src/pages/` render HTML strings with escaping, wire DOM
  events and call the Fastify API through `src/lib/api.ts` with the current Supabase access token.
- `src/features/boot/` implements the Paper Dash loading screen on a 2D canvas with pre-rendered
  sprites and an adaptive quality controller.
- `src/features/images/` implements the client-side image pipeline.
- Supabase JS is initialized with `flowType: "pkce"`, `detectSessionInUrl: true`,
  `persistSession: true` and `autoRefreshToken: true`.
- Hosted at `https://rbu-nagpur-admin.vercel.app` and packaged into the Android app with Capacitor.
- Has a PWA manifest with standalone display, paper theme colour and 192/512/maskable icons.

### Android app (`frontend/admin/android`)

- Capacitor 9 wrapper around the same admin build, app ID `in.rbu.eiadmin`, name EI Admin.
- Native plugins: Camera (gallery picker), App (deep links, launch URL and app state), Browser
  (OAuth Custom Tab), LocalNotifications, PushNotifications, Core, plus the local `AppUpdater`
  plugin (`AppUpdaterPlugin.java`) that downloads release APKs from GitHub Releases and opens
  Android's package installer.
- `MainActivity.java` registers `AppUpdaterPlugin`, configures edge-to-edge system bars with
  explicit light style and requests the highest supported display refresh rate.
- `AndroidManifest.xml` registers the `in.rbu.eiadmin://auth-callback` deep link, FCM defaults and
  required permissions, including `REQUEST_INSTALL_PACKAGES` for in-app updates.
- Current version: 1.9 (versionCode 10). minSdk 26, target 36, compile 37. Releases are published
  on GitHub Releases as `android-v<versionName>` tags with the signed APK attached.

### API (`backend`)

- Fastify 5 + TypeScript, deployed as a single Vercel serverless function (`api/index.ts`) with
  `maxDuration: 60`. Every path is rewritten to `/api/index`.
- Plugins: Helmet, rate limit (global 300/minute), CORS (origin allowlist from `ADMIN_ORIGIN`; methods `GET`, `HEAD`, `POST`, `PATCH`, `DELETE`, `OPTIONS`).
- Fastify logger redacts `req.headers.authorization`; body limit is 256 KB; `trustProxy` comes from
  `TRUST_PROXY`.
- Error handler: 4xx errors return `{ "error": message }`; 5xx errors return only
  `{ "error": "Internal server error" }` while the full error is logged server-side.
- Modules register routes: `public.ts`, `content/` (the three content tables and their presets),
  `juniors.ts`, `approvals/` (owner queue and decisions), `users/` (profile, account admin and
  invites), `auth/` (invite acceptance), `audit.ts`, `notifications.ts` and `devices.ts`.
- Services: Supabase clients (`anonClient`, `userClient`), audit + optional deploy hook, notify
  (in-app rows plus FCM fan-out), push (FCM HTTP v1 with RS256 service-account JWT).
- Middleware: `authenticate` verifies the JWT, calls `api_identity`, checks
  bans, loads the profile and attaches a user-scoped database client; `requireRole`, `staffOnly`
  and `ownerOnly` guard routes.

### Supabase

- **Postgres** in `ap-south-1` with tables for profiles, content (events, posts, team_members),
  juniors, approvals, audit logs, notifications, invites, device tokens and bans. The `private`
  schema holds the allowlist configuration and owner bootstrap addresses.
- **Auth** with the Google provider. Web sign-in uses Google Identity Services ID tokens when
  available and falls back to Supabase OAuth PKCE; Android uses PKCE through a Custom Tab. The
  provider is enabled in the dashboard with the dedicated EI Admin Google OAuth client.
- **Storage** bucket `content-images`, public read, 5 MB limit, image MIME allowlist and per-user
  folder write policies.
- **Security model** is in the database: RLS on all tables, restrictive allowed-user policies,
  triggers, and security-definer RPCs with empty `search_path` and narrowed grants.

## Request flows

### 1. Public content read

1. Visitor opens any page from the Vercel CDN. HTML, CSS, JS, fonts, artwork and photographs are
   static.
2. `public/dynamic.js` queries Supabase REST with the publishable key for published rows (the
   Events page uses events; the Team page uses team_members). The static HTML contains a fallback
   directory that is replaced only after a successful non-empty response.
3. RLS policy `events_select_published` / `posts_select_published` /
   `team_members_select_published` restricts `anon` to `status = 'published'`.
4. Images are loaded from the public storage bucket URLs or local `/media/` assets. `upscale.js`
   may enhance directory images on high-DPI displays.
5. The Fastify API also exposes `/public/events`, `/public/posts` and `/public/team` with explicit
   column lists and `Cache-Control: public, max-age=60, s-maxage=60, stale-while-revalidate=300`.

### 2. Admin submission and owner approval

1. Admin fills a Submit form (event, team profile or candidate). Photos are compressed and uploaded
   directly to Supabase Storage under `<uid>/...` with the user's JWT.
2. The client calls the API with `submit: true` (events and team profiles) or `POST /juniors`.
3. The API validates input, inserts the row as the admin (RLS requires `created_by = auth.uid()`
   and the `guard_status_change` trigger allows inserts only as `draft` or `pending`), then sets
   `status = pending`, inserts an `approvals` row and notifies Owners.
4. Each Owner gets an in-app notification row, an FCM push to registered devices, and sees the
   pending item in the Approvals tab.
5. Owner decides. The API atomically claims the approval (`UPDATE ... WHERE decision = 'pending'`),
   checks the subject is still `pending`, then sets the subject to `published` (with
   `published_at`) or `rejected`; juniors become `approved` and may create a draft team profile.
6. The submitter is notified, an audit row is written, and `notifyPublish` optionally calls the
   Vercel deploy hook.
7. Published rows appear on the website the next time a visitor loads or the feed refreshes. No
   build is required.

### 3. Admin sign-in

Web:

1. On secure origins, Google Identity Services loads the official button over the branded
   **Continue with Google** control. The hashed nonce goes to
   `google.accounts.id.initialize` and the raw nonce goes to
   `supabase.auth.signInWithIdToken({ provider: "google", token, nonce })` after Google returns
   the ID token credential.
2. If GIS is unavailable, the fallback calls
   `signInWithOAuth({ provider: "google", options: { redirectTo: origin + pathname,
   queryParams: { prompt: "select_account" } } })` to redirect the browser.
3. In the PKCE fallback, Google returns to Supabase's callback, and Supabase redirects back to the
   admin origin with a PKCE `?code=`. Supabase JS with `detectSessionInUrl: true` exchanges the
   code for a session during `getSession()`/`onAuthStateChange`.
4. The app strips OAuth params from the URL and calls `GET /me`. Eligibility is decided by the
   database through `api_identity()`.

Android:

1. `signInWithOAuth` is called with `skipBrowserRedirect: true` to obtain the authorization URL.
2. `Browser.open({ url })` opens a Chrome Custom Tab.
3. Supabase redirects to `in.rbu.eiadmin://auth-callback?code=...`; Android delivers this to
   `MainActivity` via the intent filter.
4. `App.addListener("appUrlOpen")` or `App.getLaunchUrl()` delivers the URL. The app closes the
   Custom Tab and calls `exchangeCodeForSession(code)`.
5. The rest matches web.

## Security boundaries

```mermaid
flowchart LR
    subgraph Untrusted["Untrusted: device and browser"]
        UI["Admin UI<br/>no allowlist rule in client"]
        TOK["Access token in memory / storage"]
    end

    subgraph Trusted["Trusted server code"]
        API["Fastify API<br/>JWT verify + api_identity + ban + role guards"]
    end

    subgraph Authority["Final authority: database"]
        RLS["RLS policies + restrictive allowed-users policy"]
        TRG["Triggers: auth eligibility, role, status, email, audit"]
        RPC["Security-definer RPCs with narrowed grants"]
        STP["Storage policies: folder + role + MIME + size"]
    end

    UI --> TOK --> API --> RLS
    TOK -. "direct PostgREST attempt" .-> RLS
    RLS --> TRG
    API --> RPC
    API --> STP
```

The client is treated as untrusted. Every rule enforced in the UI is also enforced by the API and,
for state and access rules, by the database:

| Rule | Client check | API check | Database enforcement |
|---|---|---|---|
| Only eligible accounts | No client rule; generic API error | `api_identity` | `auth.users` trigger, `is_allowed_user()`, restrictive RLS |
| Banned accounts lose access | Receives 403 reason | `api_identity.banned` check | `is_allowed_user()` blocks all RLS paths and role helpers |
| Only Owners publish or reject | Tabs hidden | `requireRole` / explicit role check | `guard_status_change` trigger |
| Only Owners change roles | Role selector owner only | Self-demotion and last-owner checks | `guard_role_change` trigger (GUC exception only inside `accept_invite`) |
| Only staff create content | Submit hidden for users | `staffOnly` | Insert policies check role and `created_by = auth.uid()` |
| Published content is frozen for non-owners | Edit controls hidden | PATCH role checks | `guard_status_change` trigger |
| Profile email cannot be changed | Not editable | `PATCH /me` only accepts `full_name` | `guard_profile_email` trigger |
| Audit actor email is genuine | - | Uses actor profile | `audit_force_email` trigger |
| Uploads are images under 5 MB in own folder | Client compresses | - | Bucket limits, MIME allowlist, folder + role storage policies |
| Image URLs point at our storage | - | - | URL shape CHECK constraints on content tables |

## Design decisions and rationale

| Decision | Rationale |
|---|---|
| Static public site + live Supabase feed | Zero server cost for visitors, fast CDN delivery, instant updates after approval, and graceful fallback when JS is off or the feed is empty |
| Separate admin app with no public login | Minimizes attack surface on the public site and keeps admin UI focused on phone use |
| Fastify API in front of PostgREST | Central place for validation, consistent error messages, notifications, audit writes and FCM pushes while still using the user's JWT for data access |
| No service-role key | Removes the most damaging secret from the system; RLS remains the security boundary even if the API has a bug |
| Google OAuth only, private allowlist | Eliminates password storage and reset flows; only accounts that pass the database-held allowlist can sign in, and the rule is enforced at auth, API and DB layers without exposing the rule to clients |
| Dedicated EI Admin Google OAuth client | EI Admin has its own web client, redirect URI and secret, separate from rbu-pyq, so sign-in configuration and future branding changes can be managed independently without touching the other project |
| Skip rbu-pyq device-binding cookie and JWT email redaction | EI API is on a different origin from the admin app and Android runs on `http://localhost`; strict cross-origin cookies would break OAuth. Short-lived JWTs, RLS and ban checks remain the boundary |
| Invite links instead of dashboard user creation | Owner can onboard admins from a phone with no service-role key; tokens are single-use, hashed and email-bound |
| Allowlist held only in private database config, not in client, API code or docs | The client shows generic state only, the API asks the database, and PostgreSQL enforces the rule even for direct PostgREST calls without revealing the accepted pattern |
| Updates via `guard_status_change` trigger | RLS alone cannot limit which columns change; the trigger enforces the state machine and freezes published/pending rows |
| Client-side image compression | Saves mobile upload bandwidth and Supabase storage quota; serves crisp images at 1600 px / 800 px |
| Client-side upscaling on display | Compensates for modest stored sizes on high-DPI screens without storing large originals |
| FCM notification messages for closed-app push | Notification messages are displayed by Android even when the app process is killed, producing a system heads-up banner like messaging apps |
| Paper Dash loading screen | Turns the first load into a branded, paper-toned moment while real app readiness completes; pre-rendered sprites and adaptive resolution keep it smooth at 120 Hz |
| Vercel Ignored Build Steps | README and docs changes do not trigger three unnecessary rebuilds; each project rebuilds only when its subfolder changes |

## Cost model

| Service | Plan | Limits relevant to the chapter | Cost |
|---|---|---|---|
| Vercel (3 projects) | Hobby | Fair-use bandwidth, 100 GB/month bandwidth, serverless function limits, 60 s max duration per API call | $0 |
| Supabase | Free | 500 MB database, 1 GB storage, 5 GB egress bandwidth, pauses after about 7 days of inactivity | $0 |
| Firebase Cloud Messaging | Spark | FCM messaging is free; no Blaze plan needed for notification messages | $0 |
| Google Cloud OAuth | Dedicated EI Admin web client | No billing required for OAuth sign-in | $0 |
| Domain / hosting extras | None required | Uses `vercel.app` URLs | $0 |

Egress has been kept small by design: explicit columns, small API payloads, cached public
responses, compressed images (roughly 45 to 520 KB main images and smaller thumbnails) and a
static-first website.

## Failure modes and fallbacks

| Failure | Effect | Fallback / behavior |
|---|---|---|
| Supabase feed empty, errors or JS disabled | Live directory does not replace static content | Static archive and roster remain visible on public pages |
| Website JavaScript fails | Filters, dialogs and live data unavailable | Navigation, layout and static stories work without JS |
| FCM not configured or token invalid | No closed-app push | In-app notifications, polling, heads-up banner and local notifications continue; invalid tokens are deleted |
| Backend unreachable from admin app | Data actions fail with a network message | App shows a clear error; login screen reports the API base URL it tried |
| API cold start | First request may be slower | Vercel serverless warm instance after start; UI shows loading skeletons |
| Supabase project paused (free tier inactivity) | Queries fail until restored | Resume in Supabase dashboard or keep active with periodic light activity |
| Google provider not enabled or redirect missing | OAuth authorize request returns HTTP 400 `Unsupported provider: provider is not enabled` or Google returns `redirect_uri_mismatch` | Configure provider and redirect URI as in authentication.md |
| Ineligible Google account tries to sign in | Supabase may create a session only if the provider allows it, then the API and DB reject | App signs out locally with `You do not have access to this application.`; if account creation reached `auth.users`, the trigger rejects it |
| Banned admin reopens app | API returns 403 with ban reason | App signs out locally and shows the reason |
| Admin's photo still uploading | Submit pressed while processing | Form blocks submission with a message to wait a moment |
| Old Android WebView lacks `createImageBitmap` | Image decode | Falls back to `<img>` element decoding |
| Device cannot decode image or canvas fails | Upload impossible | Clear inline error; admin can try another photo or lower-resolution image |
| Pending content is withdrawn after approval decision race | Stale submission | Atomic claim on approvals and subject status check return 409 |
| Stale admin session token | API returns 401 | Supabase auto-refresh normally handles it; otherwise app returns to login |

## Known limitations

- The admin app has no password fallback. If a Google account is unavailable, an Owner must promote
  or invite another eligible account, or a break-glass owner must be added manually.
- Free-tier Supabase can pause after a week without activity; there is no automated uptime guard in
  the repo yet.
- Website team social links are placeholders in some cards, and Varad Aranke does not yet have a
  card or photo. No published roster of the eight EI colleges has been confirmed, so none is
  invented.
- `backend/prisma/` is kept as a schema reference only; runtime data access is via supabase-js and
  PostgREST.
- The public site has no server-side rendering of published rows; live content depends on client
  JavaScript, with static content as fallback.
- The two external chapter sites `www.vidarbhavaibhav.org` and `www.engineeringindia.co.in` did not
  resolve during earlier checks and are kept only as links.
