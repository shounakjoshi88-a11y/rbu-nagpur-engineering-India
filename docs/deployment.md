# Deployment

Everything runs on free tiers at $0 per month: three Vercel Hobby projects, one Supabase Free
project and one Firebase Spark project (FCM only). This document covers what each service needs,
how to configure it, how to deploy, and how to verify a release.

## Services and URLs

| Service | Identifier | URL or region | Plan |
|---|---|---|---|
| Public website | Vercel project `rbu-nagpur-engineering-india`, root `frontend/web` | `https://rbu-nagpur-engineering-india.vercel.app` | Hobby |
| Admin app (PWA) | Vercel project `rbu-nagpur-admin`, root `frontend/admin` | `https://rbu-nagpur-admin.vercel.app` | Hobby |
| API | Vercel project `rbu-nagpur-api`, root `backend` | `https://rbu-nagpur-api.vercel.app` | Hobby |
| Database, Auth, Storage | Supabase project `oyqaczokmcryycxbwjia` | `ap-south-1` | Free |
| Push messaging | Firebase project `ei-admin-c3781` | Android package `in.rbu.eiadmin` | Spark |
| Source repository | `shounakjoshi88-a11y/rbu-nagpur-engineering-India` | Branch `main` | GitHub |

Supabase project URL: `https://oyqaczokmcryycxbwjia.supabase.co`.

## Environment variables

### Backend (`backend`)

Set in Vercel Project Settings > Environment Variables for Production (and Preview if previews
should work). Local values go in `backend/.env`, copied from `.env.example`.

| Variable | Required | Default | Production value or notes |
|---|---|---|---|
| `SUPABASE_URL` | Yes | none | `https://oyqaczokmcryycxbwjia.supabase.co` |
| `SUPABASE_ANON_KEY` | Yes | none | Publishable/anon key. Not the service-role key |
| `ADMIN_ORIGIN` | No | `http://localhost:5174,http://localhost,https://localhost` | Comma-separated CORS allowlist. Production must include `https://rbu-nagpur-admin.vercel.app` |
| `PORT` | No | `3000` | Local only; Vercel ignores it |
| `HOST` | No | `0.0.0.0` | Local only |
| `NODE_ENV` | No | `development` | Leave unset or `production` on Vercel |
| `TRUST_PROXY` | No | `false` | Set `true` on Vercel so rate limits see real client IPs |
| `FCM_SERVICE_ACCOUNT` | No | empty | Full Firebase service-account JSON (one line or escaped newlines). Empty disables push, in-app notifications still work |
| `VERCEL_DEPLOY_HOOK_URL` | No | empty | Optional. When set, approving content triggers this deploy hook |
| `DATABASE_URL`, `DIRECT_URL` | No | none | Postgres URLs for SQL tooling only. Not read at runtime |

Missing `SUPABASE_URL` or `SUPABASE_ANON_KEY` throws `Missing required env var: <name>` at startup.

There is no `SUPABASE_SERVICE_ROLE_KEY` variable anywhere. Never add one.

### Admin app (`frontend/admin`)

| Variable | Required | Default if unset | Production value |
|---|---|---|---|
| `VITE_API_URL` | Yes in production | `http://127.0.0.1:3100` | `https://rbu-nagpur-api.vercel.app` |
| `VITE_SUPABASE_URL` | No | `https://oyqaczokmcryycxbwjia.supabase.co` | leave unset |
| `VITE_SUPABASE_ANON_KEY` | No | publishable key fallback in `src/config.ts` | leave unset |

`VITE_*` values are compiled into the client bundle. They must contain only public values
(project URL and publishable key). Never put the Google client secret, Firebase service account or
any private API key in a `VITE_*` variable.

### Public website (`frontend/web`)

No environment variables. `frontend/web/public/site-config.js` contains the Supabase URL and
publishable key for direct PostgREST reads.

## Vercel projects

All three projects are connected to the GitHub repository and deploy from `main`. Each has:

- **Root Directory** set to its monorepo subfolder:
  - `frontend/web`
  - `frontend/admin`
  - `backend`
- **Framework preset** and build defaults:
  - Web: Vite, build `npm run build` (or `npm ci && npm run build`), output `dist`.
  - Admin: Vite, build `npm run build` which also runs `tsc --noEmit`, output `dist`.
  - Backend: `backend/vercel.json` sets `installCommand: "npm install --include=dev"`,
    rewrites `/` and `/(.*)` to `/api/index`, and allows `api/index.ts` a `maxDuration` of 60
    seconds. `api/index.ts` re-exports the Fastify serverless handler from `src/app.ts`.
- **Ignored Build Step**: a command that compares the pushed commit range with its subfolder and
  exits successfully (skip) when nothing in that subfolder changed. A typical Vercel command is:
  ```bash
  git diff --quiet HEAD^ HEAD -- <subfolder>
  ```
  Vercel skips the build when the command exits 0. The exact subfolder differs per project
  (`frontend/web`, `frontend/admin`, `backend`). This makes a docs-only or README-only push show
  three green ignored statuses instead of rebuilding every app. It also means a push that changes
  only `docs/` does not produce a new deployment, which is expected.
- **Git Fork Protection** disabled (not needed for a single-maintainer repository and it blocks
  normal PR/fork workflows).
- **Production branch**: `main`.

Manual deploy from a subfolder (still works even if the ignored step would skip):

```powershell
cd frontend/web      # or frontend/admin or backend
npx --yes vercel --prod --yes
```

### Backend serverless notes

- `api/index.ts` default-exports the handler. `src/app.ts` caches one `readyPromise` so a warm
  function lambda reuses the Fastify instance.
- `TRUST_PROXY=true` is required on Vercel so `@fastify/rate-limit` keys on the real client IP
  rather than the proxy.
- `ADMIN_ORIGIN` must include the admin production origin, otherwise browser calls from
  `https://rbu-nagpur-admin.vercel.app` fail CORS preflight.
- Function logs appear in the Vercel project's Logs tab. The `Authorization` header is redacted.

### Headers

`frontend/web/vercel.json` and `frontend/admin/vercel.json` both send CSP, `X-Frame-Options:
DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin` and
`Permissions-Policy: camera=(), microphone=(), geolocation=()`. The admin app additionally sends
`Strict-Transport-Security: max-age=63072000; includeSubDomains`, injects the same CSP as a meta
tag in the Android build, and allows Google Identity Services origins in its CSP
(`https://accounts.google.com/gsi/client` for scripts, `https://accounts.google.com/gsi/style` for
styles, `https://accounts.google.com/gsi/` for connections and frames) for the web ID-token
sign-in flow. The exact policies are documented in [website.md](website.md) and
[admin-app.md](admin-app.md).

If the Supabase project ref ever changes, update all of these together:

1. `frontend/web/public/site-config.js`
2. `frontend/web/vercel.json` CSP (`img-src`, `connect-src`)
3. `frontend/admin/vercel.json` CSP (`img-src`, `connect-src`)
4. `frontend/admin/src/config.ts` fallback `SUPABASE_URL` and `SUPABASE_ANON_KEY`
5. Image URL CHECK constraints in a new migration (they pin the current project host)
6. Backend `SUPABASE_URL` and `SUPABASE_ANON_KEY`
7. `frontend/web/public/dynamic.js` uses `SITE_CONFIG`, so it follows `site-config.js`
8. Android WebView assets after rebuilding the admin app

### Branch protection

`main` on GitHub is protected:

- Requires the three Vercel checks (website, admin, API) and one pull request approval.
- Blocks force pushes and deletions.
- The repository Owner can bypass with `remote: Bypassed rule violations` when pushing directly
  (for example a docs-only commit that gets ignored checks, or an urgent fix).

PRs #1 and #2 were authored by Shounak Joshi through Arpit Gupta's account using Codex access
Arpit provided. Credit is recorded in the README team section.

## Supabase setup

### Project and migrations

Project `oyqaczokmcryycxbwjia` in `ap-south-1`. Migrations live in `supabase/migrations/` and are
the source of truth:

| # | File |
|---|---|
| 1 | `20261211040000_create_core_schema.sql` |
| 2 | `20261211043000_add_team_members_and_write_policies.sql` |
| 3 | `20261211050000_add_notifications_and_invites.sql` |
| 4 | `20261211060000_add_image_pipeline.sql` |
| 5 | `20261211070000_security_hardening.sql` |
| 6 | `20261211080000_deep_audit_fixes.sql` |
| 7 | `20261216090000_add_device_tokens.sql` |
| 8 | `20261217090000_auth_domain_guard.sql` |
| 9 | `20261218090000_security_audit_fixes.sql` |

Apply new migrations with the Supabase CLI (`supabase db push`) or by running the SQL file in the
dashboard SQL editor, in filename order. Never edit an already-applied migration. Check the live
object list after applying:

```sql
select tablename, rowsecurity
from pg_tables
where schemaname = 'public'
order by tablename;
```

All app tables should show row security enabled. Five tables plus storage have restrictive
policies; see [database.md](database.md).

### Storage bucket

Migration 4 creates the public `content-images` bucket with a 5 MB limit and MIME allowlist
`image/webp`, `image/jpeg`, `image/png`. Migration 5 restricts uploads to `<uid>/` folders.
Migration 6 pins content image URLs to this bucket path. Migration 8 adds the restrictive
`allowed users only` storage policy. No manual dashboard step is required beyond migrations.

### Authentication providers and URLs

Authentication > Providers > Google:

1. Enable Google.
2. Client ID:
   `873037976099-dkaj4vp4t5397e07gea7lhu444ncqi4p.apps.googleusercontent.com`
3. Client secret: the secret generated for the dedicated `EI Admin` Google OAuth client. It is
   stored only in Supabase and is not in this repository.
4. Save.

Authentication > URL Configuration:

| Setting | Value |
|---|---|
| Site URL | `https://rbu-nagpur-admin.vercel.app` |
| Redirect URLs | `https://rbu-nagpur-admin.vercel.app/**` |
| | `https://rbu-nagpur-admin.vercel.app` |
| | `http://localhost:5173/**` |
| | `http://localhost:5174/**` |
| | `http://127.0.0.1:5173/**` |
| | `http://127.0.0.1:5174/**` |
| | `in.rbu.eiadmin://auth-callback` |

The wildcard entries support local Vite ports. Production needs the admin origin and the Android
custom scheme. `prompt=select_account` opens Google's chooser. Eligibility is enforced by the
database trigger and RLS using the private allowlist; the OAuth request sends no domain hint.

Current status check before enabling or after changing configuration:

```powershell
$url = "https://oyqaczokmcryycxbwjia.supabase.co/auth/v1/authorize?provider=google&redirect_to=https://rbu-nagpur-admin.vercel.app"
try {
  $r = Invoke-WebRequest -Uri $url -MaximumRedirection 0 -ErrorAction Stop
  $r.StatusCode
} catch {
  $_.Exception.Response.StatusCode.value__
  $_.ErrorDetails.Message
}
```

Expected when enabled: HTTP 302 with a `Location` header to `accounts.google.com`. If it returns
HTTP 400 `{"code":400,"error_code":"validation_failed","msg":"Unsupported provider: provider is
not enabled"}`, the Google provider is not enabled in the EI Supabase project yet.

### Owner bootstrap

The Owner address and the allowlist are seeded out of band in the live database's `private`
schema (`private.owner_emails` and `private.auth_config`); migration 10 dropped the old public
`owner_emails` table and no values are committed to the repository. The first Google sign-in with
an email in `private.owner_emails` creates a profile with role `owner`. Ineligible accounts are
rejected by the auth trigger and API. See
[authentication.md](authentication.md#owner-bootstrap-and-recovery) for manual recovery SQL.

### Free-tier limits and pausing

- Database 500 MB, storage 1 GB, egress 5 GB per month.
- Free projects pause after about one week without activity. A paused project returns errors until
  it is resumed from the dashboard or hit by a request. Add an external scheduler or uptime ping
  to `/health` if pauses become disruptive; that does not require any code change.
- Vercel Hobby serverless functions cold-start; the first request after idle can take a second.

## Google Cloud setup

EI Admin uses a dedicated Google OAuth client named `EI Admin`, separate from rbu-pyq:

- Application type: **Web application**
- Client ID: `873037976099-dkaj4vp4t5397e07gea7lhu444ncqi4p.apps.googleusercontent.com`
- Authorized JavaScript origins: `https://rbu-nagpur-admin.vercel.app` (the web app loads Google
  Identity Services and receives the ID token popup from this origin; add local dev origins only if
  local GIS testing is needed)
- Authorized redirect URIs: only
  `https://oyqaczokmcryycxbwjia.supabase.co/auth/v1/callback` (used by the Android Custom Tab flow
  and the web PKCE fallback)
- Client secret: stored only in Supabase Authentication > Providers > Google. Never commit it or
  put it in a `VITE_*` variable.

The OAuth consent screen belongs to the Google Cloud project that contains this client. Configure
its app name and support email for EI Admin if it is in its own project; if it shares a Google
Cloud project, it shares that project's consent screen. The rbu-pyq client stays untouched.

Configured on 2026-12-18: the `EI Admin` OAuth client has
`https://rbu-nagpur-admin.vercel.app` in Authorized JavaScript origins and keeps the Supabase
callback as its only redirect URI. Google can take a few minutes to apply origin changes.

Verification from 2026-12-17: the Supabase authorize endpoint returns HTTP 302 and redirects to
`accounts.google.com` with this client ID, and Google accepts the request and advances to its
account chooser. The Supabase Google provider is enabled with this client and the redirect URI is
accepted. End-to-end owner sign-in still needs to be completed in a browser and on the Android
app.

## Firebase Cloud Messaging

Project `ei-admin-c3781`, Spark plan. FCM is free on Spark. Steps to complete push delivery:

1. In Firebase Console > Project Settings > Service accounts, click **Generate new private key**.
   A JSON file downloads. Treat it as a secret.
2. In Vercel project `rbu-nagpur-api` > Settings > Environment Variables, add
   `FCM_SERVICE_ACCOUNT` with the full JSON contents for Production (and Preview if desired).
   Paste minified JSON or keep newlines; `JSON.parse` accepts both. Redeploy the API after adding
   or changing it.
3. In Firebase Console > Project Settings > Your apps, select the Android app
   `in.rbu.eiadmin` (package `in.rbu.eiadmin`). Add the SHA-1 fingerprint of the signing
   certificate used to build the installed APK:
   - Debug keystore:
     `41:5A:50:D4:FA:B0:C5:64:3D:58:06:5F:E6:18:EC:D0:14:E2:CD:85`
   - Release keystore: `keytool -list -v -keystore <file> -alias <alias>` and add SHA-1 and SHA-256.
4. Download the refreshed `google-services.json` into `frontend/admin/android/app/`.
5. Rebuild the admin bundle, run `npx cap sync android`, rebuild and reinstall the APK.
6. Grant the notification permission on the phone when prompted and sign in with an admin
   account so the FCM token registers through `POST /devices`.

Without `FCM_SERVICE_ACCOUNT`, in-app notification rows, the badge, the heads-up banner and
foreground local notifications still work. Closed-app banners need FCM.

The backend's `sendPushToUsers()` signs a Google OAuth token from the service account, sends FCM
HTTP v1 messages with `priority: HIGH` and Android `notification` payload on channel `approvals`,
times out each request after 10 seconds, caps fan-out at 20 device tokens, and deletes tokens
FCM reports as `UNREGISTERED` or `INVALID_ARGUMENT`. Push failures are logged and never fail the
API call.

## Android artifact and releases

The Android app is not distributed through Play. Builds are published in the GitHub repository's
Releases section at
`https://github.com/shounakjoshi88-a11y/rbu-nagpur-engineering-India/releases` in two update
channels, one release per channel for every version:

- `android-v<versionName>` (for example `android-v1.13`): stable channel, built with the default
  `updateChannel=stable`, published as GitHub Latest. Normal APKs and the web admin download use
  this release; non-vivo devices update from it.
- `android-<versionName>-vivo` (for example `android-1.13-vivo`): vivo channel, built with
  `-PupdateChannel=vivo`. Only vivo/iQOO APKs follow it. The tag does not start with `android-v`,
  so older clients and stable builds never pick it up.

Each APK has its channel compiled into the `update_channel` string resource and its in-app updater
only reads that channel's tags. The 1.12 split happened mid-cycle: `android-v1.12` is the stable
1.12 release (versionCode 13) and `android-1.12-vivo` is the vivo/iQOO variant of 1.12 (versionCode
14). From the next version onward both channels are built and published together from the same
`versionCode` and `versionName`.

Distribution and update notes:

- Build outputs: `frontend/admin/android/app/build/outputs/release-channels/EI-Admin-<version>-stable.apk`
  and `EI-Admin-<version>-vivo.apk`. The stable APK is also copied to `EI-Admin.apk` in the
  repository root (gitignored).
- The release is signed with the beta keystore `C:\Users\shoun\ei-admin-beta.jks` through the
  gitignored `frontend/admin/android/keystore.properties`. Its SHA-1 is the same as the registered
  debug fingerprint (`41:5A:50:D4:FA:B0:C5:64:3D:58:06:5F:E6:18:EC:D0:14:E2:CD:85`), so it keeps
  the upgrade path from debug 1.5, 1.6 and 1.7 installs and works with the existing Firebase
  `google-services.json`. Back up the keystore and passwords; never commit them.
- Bump `versionCode` and `versionName` in `frontend/admin/android/app/build.gradle`, commit and push,
  then run `pwsh -File scripts\release-android.ps1 -Notes "..."` from the repository root. The
  script rebuilds web and Android for both channels, checks that local `HEAD` equals `origin/main`,
  and creates both GitHub Releases. It refuses to replace existing tags. Pass `-Channel stable` or
  `-Channel vivo` to build and publish only one channel.
- Installed apps check GitHub Releases for the newest release of their own channel. When it is
  newer than the installed `versionName`, Android users get a bottom update pill and local
  notification with an Install action that downloads the APK and hands it to the installer. Web
  admin users see the release in the Account tab and can download the stable APK in a new tab.
- Stable APKs hand the APK to Android's package installer through FileProvider. vivo/iQOO APKs use
  `PackageInstaller.Session` (avoids vivo's V-Appstore installer) and fall back to saving the APK to
  public Downloads if the session cannot be started.
- Play Protect may warn on sideloaded builds. Tap **More details**, then **Install anyway**.
- Only install the EI Admin app on the Owner's phone; do not touch other apps or device settings.
- A draft or prerelease GitHub Release is ignored by the in-app updater, which allows testing a
  build before promoting it to latest.

## Release runbook

1. Make changes locally and run checks:
   - Backend: `cd backend && npm ci && npx tsc --noEmit`.
   - Admin: `cd frontend/admin && npm ci && npm run build`.
   - Web: `cd frontend/web && npm ci && npm run build`.
   - Docs: run the em dash check from `docs/README.md`.
2. Commit on a branch or directly to `main` if you are the Owner.
   - Git identity for this repository: use the Git identity configured locally for your commits.
3. Push. Vercel builds only projects whose subfolder changed.
4. Watch the three Vercel deployments or open the projects dashboard.
5. Verify:
   - `GET https://rbu-nagpur-api.vercel.app/health` returns `{"ok":true,...}`.
   - `GET https://rbu-nagpur-api.vercel.app/` returns the endpoint list, not 500.
   - Website pages load with CSP headers intact (browser devtools console has no CSP errors).
   - Admin app loads, shows the updated UI and completes Google sign-in.
6. For Android changes: bump the version, build admin bundle with production API URL,
   `npx cap sync android`, build and test the release on the device, then publish the GitHub
   Release with `scripts/release-android.ps1` (or `-SkipBuild` after a verified local build).

### Rollback

- Vercel keeps previous deployments. In each project's Deployments tab, open the last good
  deployment and choose **Promote to Production** (or **Instant Rollback**). This reverts the
  hosting layer within seconds.
- For database changes, Vercel rollback alone is not enough. Apply a new corrective migration
  that restores the previous behavior; never edit an applied migration.
- For an Android regression in-app updates cannot downgrade `versionCode`. Publish a new higher
  version with the fix, or have the Owner uninstall and install the previous APK manually if the
  app cannot start. The app is single-task and local storage is WebView storage, so clearing app
  data resets the local session if needed.

## Cost model

| Service | Free tier | Current usage | Cost |
|---|---|---|---|
| Vercel Hobby (3 projects) | Static + serverless within hobby limits | Low traffic, small functions | $0 |
| Supabase Free | 500 MB DB, 1 GB storage, 5 GB egress, pausing after idle | Tiny rows, compressed images | $0 |
| Firebase Spark | FCM free | Only push messages | $0 |
| Google Cloud OAuth | Free for standard consent screen | Sign-in only | $0 |
| GitHub | Public/private repo | Source and PRs | $0 |

No paid API keys or add-ons are required.

## Verification checklist after any deploy

1. Website loads on mobile and desktop; navigation and footer render.
2. Events and Team show live rows if any exist; otherwise static fallback.
3. Admin app loads: Paper Dash completes, login card appears without duplicate logos.
4. Authorize endpoint returns 302 to Google, and the web login button opens Google's account
   chooser popup.
5. The Owner account signs in on web and Android and sees Owner tabs.
6. An ineligible Google account is rejected with `You do not have access to this application.`
   and the API returns 403 with its token.
7. Invite an admin, accept the link, and confirm limited tabs.
8. Ban and unban the admin; confirm the ban reason surfaces.
9. Submit and approve an event; it appears on the public site under Upcoming or Past correctly.
10. With the Android app closed, trigger an approval; a system notification banner appears (FCM
    configured).
11. `/health` returns ok and response headers include the CSP on web and admin.

## Common deployment failures

| Symptom | Cause | Fix |
|---|---|---|
| Vercel build fails on SQL editor files or root | Project Root Directory not set to subfolder | Set Root Directory in project settings |
| Admin production build calls `http://127.0.0.1:3100` | `VITE_API_URL` missing in Vercel env | Set `VITE_API_URL=https://rbu-nagpur-api.vercel.app` and redeploy |
| Browser CORS error calling API | Admin origin missing from `ADMIN_ORIGIN` | Include `https://rbu-nagpur-admin.vercel.app` and redeploy API |
| API returns 500 at `/` | Old build before the root route fix or missing default export | Confirm `api/index.ts` and `src/app.ts` default export; redeploy |
| Rate limits apply to all users together | `TRUST_PROXY` not set | Set `TRUST_PROXY=true` in Vercel and redeploy |
| CSP blocks images or API | Supabase project ref changed or new origin added | Update CSP `img-src`, `connect-src` and the Google Identity Services entries in the admin `vercel.json` |
| GIS popup shows `Error 401: invalid_client` with `no registered origin` | Admin origin missing from Authorized JavaScript origins | Add `https://rbu-nagpur-admin.vercel.app` to the `EI Admin` OAuth client and wait a few minutes |
| Push never arrives on closed app | `FCM_SERVICE_ACCOUNT` missing, wrong JSON, or SHA-1 not in Firebase | Set env var, add fingerprint, refresh `google-services.json`, rebuild APK |
| Docs-only push shows some deployments skipped | Ignored Build Step works as designed | No action; deploy manually if a rebuild is truly wanted |
| Changes pushed by another account blocked | Branch protection requires Vercel checks and one approval | Open a PR and get approval, or use the Owner account |
