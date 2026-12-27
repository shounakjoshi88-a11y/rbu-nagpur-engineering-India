# Local development

This guide runs the whole stack on a developer machine: Fastify API, public website, admin PWA
and optionally the Android wrapper. The apps are independent packages with their own
`package.json`; there is no root workspace install.

Repository root in examples: `D:\Q_project\projects\rbu-nagpur-engineering-India`.

## Prerequisites

| Tool | Tested version | Notes |
|---|---|---|
| Node.js | `v24.12.0` | Node 22+ with npm works |
| npm | `11.6.2` | Ships with Node |
| Git | any recent | Windows PowerShell examples use `git status`, `git log` |
| JDK | 21 | Only needed for `npx cap sync` / Gradle. Machine path: `C:\Users\shoun\AppData\Local\Temp\opencode\jdk21\jdk-21.0.13.1+2` |
| Android SDK | Platform API 36, build-tools; `compileSdk 37` configured | `D:\Android\Sdk`, adb at `D:\Android\Sdk\platform-tools\adb.exe` |
| Browser | Current Chrome or Edge | Needed for Google OAuth and CSP checks |

No Docker, no local Postgres and no Supabase CLI are required for normal frontend or backend
work: local development talks to the live Supabase project `oyqaczokmcryycxbwjia` using the
publishable key and the signed-in user's JWT. Schema changes are applied as SQL migrations.

## Ports and URLs

| App | Command | Default URL |
|---|---|---|
| API | `npm run dev` in `backend` | `http://localhost:3000` (set `PORT=3100` to match the admin default) |
| Public website | `npm run dev` in `frontend/web` | `http://localhost:5173` |
| Admin app | `npm run dev -- --port 5174 --host 127.0.0.1` in `frontend/admin` | `http://127.0.0.1:5174` |

Admin app configuration defaults:

- `VITE_API_URL` default is `http://127.0.0.1:3100`. If the backend runs on port 3000, either run
  the backend with `PORT=3100` or set `$env:VITE_API_URL = "http://127.0.0.1:3000"`.
- `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` default to the live project URL and the
  publishable key, so no admin `.env` is strictly required for local work.

Backend CORS default `ADMIN_ORIGIN` is
`http://localhost:5174,http://localhost,https://localhost`. If you open the admin app at
`http://127.0.0.1:5174`, add that origin to `ADMIN_ORIGIN` in `backend/.env` or open it via
`http://localhost:5174`.

Supabase redirect allowlist should include:

```text
http://localhost:5173/**
http://localhost:5174/**
http://127.0.0.1:5173/**
http://127.0.0.1:5174/**
```

## First-time setup

### 1. Clone and inspect

```powershell
git clone https://github.com/shounakjoshi88-a11y/rbu-nagpur-engineering-India.git
cd rbu-nagpur-engineering-India
git status
```

The backend and frontend folders each have their own `package-lock.json`; run `npm ci` rather
than `npm install` when the lockfile is unchanged, and `npm install` only when intentionally
adding dependencies.

### 2. Supabase and environment files

Create `backend/.env` from `backend/.env.example`:

```dotenv
SUPABASE_URL=https://oyqaczokmcryycxbwjia.supabase.co
SUPABASE_ANON_KEY=<publishable key>
PORT=3100
NODE_ENV=development
ADMIN_ORIGIN=http://localhost:5174,http://127.0.0.1:5174,http://localhost,https://localhost
```

Optional:

```dotenv
FCM_SERVICE_ACCOUNT={"type":"service_account", ...}
VERCEL_DEPLOY_HOOK_URL=https://api.vercel.com/v1/integrations/deploy/...
TRUST_PROXY=false
```

Rules:

- The publishable key is safe for client code. A service-role key must never be placed in
  `backend/.env`, `frontend/admin/.env`, `frontend/web`, Vercel or anywhere in the repository.
- `DATABASE_URL` and `DIRECT_URL` in `.env.example` are for SQL tooling only and are not read by
  the runtime.
- `backend/.env` is gitignored. Never commit it.

The public key can be read from `frontend/web/public/site-config.js` (it is the same Supabase
project's publishable key).

### 3. Run the backend

```powershell
cd backend
npm ci
npm run dev
```

`npm run dev` runs `tsx watch src/server.ts`. Start-up fails fast if `SUPABASE_URL` or
`SUPABASE_ANON_KEY` is missing. Check:

```powershell
Invoke-RestMethod http://localhost:3100/health
Invoke-RestMethod http://localhost:3100/
```

Other scripts:

```powershell
npm run typecheck   # tsc --noEmit
npm run build       # tsc -p tsconfig.json
npm start           # tsx src/server.ts (no watch)
```

### 4. Run the public website

```powershell
cd frontend/web
npm ci
npm run dev
```

Open `http://localhost:5173`. The Vite plugin renders the shared header and footer, so the raw
HTML files show `<!-- chapter-header -->` placeholders if opened from disk; always use the dev
server or built output. `site-config.js` already points at the live Supabase project, so
published rows appear locally; if the database is empty the static directories remain.

Other scripts:

```powershell
npm run build     # static output in dist/
npm run preview   # serve dist/
npm run art       # regenerate seeded banyan WebP artwork (needs @napi-rs/canvas)
```

### 5. Run the admin app in the browser

```powershell
cd frontend/admin
npm ci
$env:VITE_API_URL = "http://127.0.0.1:3100"
npm run dev -- --port 5174 --host 127.0.0.1
```

Open `http://127.0.0.1:5174` (matching the CORS origin you configured) or
`http://localhost:5174`. Editing the hosted production database from local development is real:
accounts you create, approvals you decide and bans you apply affect the live project. Use test
accounts or clean up after testing.

Other scripts:

```powershell
npm run build     # tsc --noEmit && vite build
npm run preview   # serve dist/
```

Note: `npm run build` without `VITE_API_URL` bakes in the localhost default. Always set
`$env:VITE_API_URL = "https://rbu-nagpur-api.vercel.app"` before a production or APK build.

### 6. Android app

Android build and install steps, including JDK and Gradle flags, live in
[android-app.md](android-app.md#build-steps). Short version:

```powershell
cd frontend/admin
$env:VITE_API_URL = "https://rbu-nagpur-api.vercel.app"   # or a reachable local URL with adb reverse
npm run build
npx cap sync android

cd android
$env:JAVA_HOME = "C:\Users\shoun\AppData\Local\Temp\opencode\jdk21\jdk-21.0.13.1+2"
.\gradlew.bat assembleDebug --console=plain --no-daemon --max-workers=2 `
  "-Dorg.gradle.jvmargs=-Xmx768m -XX:MaxMetaspaceSize=384m -XX:ReservedCodeCacheSize=128m" `
  "-Pkotlin.compiler.execution.strategy=in-process"
```

For testing the Android app against a local backend over USB:

```powershell
& "D:\Android\Sdk\platform-tools\adb.exe" reverse tcp:3100 tcp:3100
```

Then build the admin bundle with `VITE_API_URL=http://127.0.0.1:3100` before `npx cap sync
android`. Remember to switch back to the production URL for a real build. The App uses
`http://localhost` as its WebView scheme and permits cleartext only to loopback hosts
(`localhost`, `127.0.0.1`, `10.0.2.2`) for local work; every other destination requires HTTPS.

## Working on database changes

1. Add a new SQL file under `supabase/migrations/` with a timestamp prefix later than the last
   file (`20261218090000_security_audit_fixes.sql` is currently last).
2. Make the migration idempotent or guarded where practical (`create or replace`, `drop policy if
   exists`, `do $$ ... $$` blocks).
3. Apply it to the live project `oyqaczokmcryycxbwjia` through the Supabase SQL editor or CLI.
4. Verify the object and policy state with the queries in [database.md](database.md#common-database-tasks).
5. Update [database.md](database.md), [authentication.md](authentication.md) or [api.md](api.md)
   in the same change.
6. Never edit a migration that is already applied. Add a corrective migration instead.

Create a separate Supabase project if you need a disposable database for destructive testing.
Do not point experiments at the production project ref.

## Testing approach

There is no automated test suite in any package (`backend`, `frontend/web`, `frontend/admin`).
Quality gates are TypeScript checks, production builds and manual verification on real devices.

### Automated checks available

```powershell
cd backend && npx tsc --noEmit
cd frontend/admin && npm run build
cd frontend/web && npm run build
```

Docs em dash check (from the repository root):

```powershell
Get-ChildItem -Recurse -File -Include *.md |
  Where-Object { $_.FullName -notmatch "node_modules" } |
  ForEach-Object {
    $n = ([regex]::Matches((Get-Content $_.FullName -Raw), [char]0x2014)).Count
    if ($n -gt 0) { "$($_.FullName): $n" }
  }
```

### Manual API checks

```powershell
# Public route and cache header
$r = Invoke-WebRequest http://localhost:3100/public/events
$r.Headers["Cache-Control"]

# No token
try { Invoke-RestMethod http://localhost:3100/me } catch { $_.ErrorDetails.Message }

# With a user access token from the admin app session
$token = "<access token>"
Invoke-RestMethod http://localhost:3100/me -Headers @{ Authorization = "Bearer $token" }
```

For DB enforcement checks, run PostgREST requests with the publishable key and a user JWT, or run
the SQL checks in [database.md](database.md):

- `api_identity()` should return `allowed: false` and role `user` for a personal Gmail account.
- Inserting an event as a banned or outsider JWT should be rejected by RLS.
- Calling an Owner-only route with an Admin token should return 403.

### Manual UI checks

- Public site: pages, responsive layout, live feed replacing static fallback, filters, dialog,
  hash links, reduced motion, chapter track placement.
- Admin PWA: Paper Dash boot, login card position, Google sign-in, invite accept/dismiss, submit
  event/team/candidate, My submissions date fix and resubmit, approval queue, notifications
  heads-up and badge, accounts role/ban/unban, audit, account name and log out.
- Android: custom-tab OAuth return, cold launch deep link, status bar icons in dark mode, 120 Hz
  boot animation stats at `window.__EI_BOOT_STATS__`, local and FCM notifications on a closed app.

## Common local issues

| Symptom | Cause | Fix |
|---|---|---|
| Backend throws `Missing required env var: SUPABASE_URL` | `.env` missing or not in `backend/` | Copy `.env.example` to `.env` and fill values |
| Admin shows `Signed in, but cannot reach the backend API at ...` | API not running, wrong port, or CORS origin rejected | Start backend on the port in `VITE_API_URL`; add the admin origin to `ADMIN_ORIGIN` |
| Browser console CORS preflight failure | Origin mismatch (`localhost` vs `127.0.0.1`) or port not in `ADMIN_ORIGIN` | Use matching host/port or extend `ADMIN_ORIGIN` |
| Google sign-in returns to admin with no session | Local port not in Supabase redirect allowlist or provider not enabled | Add `http://localhost:5174/**` and the other local URLs; enable Google provider |
| `Unsupported provider: provider is not enabled` | Google provider disabled in the EI Supabase project | Enable it in Authentication > Providers > Google |
| Google shows `redirect_uri_mismatch` | Missing Supabase callback in Google Cloud | Add `https://oyqaczokmcryycxbwjia.supabase.co/auth/v1/callback` |
| Admin login loops or rejects account | Account is not eligible under `private.auth_config`, or banned | Use an eligible account; check `<ban reason>` shown by API |
| Header/footer missing on website | Opened HTML file directly or running without Vite | Use `npm run dev` or `npm run preview` |
| CSP error in console | New external origin not allowlisted | Add the origin to the relevant `vercel.json` CSP (and dev server headers if any) |
| `npm run build` admin produces app that calls localhost | `VITE_API_URL` not set | Set it to the production API URL and rebuild |
| Android Gradle fails with Java version error | `JAVA_HOME` points at another JDK | Set `JAVA_HOME` to the JDK 21 path for the shell |
| Android Gradle killed or OOM | Default daemon and workers too heavy | Use `--no-daemon --max-workers=2` and the reduced `-Dorg.gradle.jvmargs` flags |
| `adb` not found | Android platform-tools not on PATH | Call `D:\Android\Sdk\platform-tools\adb.exe` directly or add it to PATH |
| Vercel check skipped on push | Ignored Build Step skipped untouched subfolders | Expected; use manual `vercel --prod` if a deploy is needed |
| PowerShell shows odd characters in console output | Console decoding of UTF-8 symbols like middle dots | File content is UTF-8; read with an editor or set `[Console]::OutputEncoding` |

## Safety rules for this workspace

- Never run `taskkill /F /IM node.exe` or kill Node by image name on this machine. Many MCP
  servers are Node processes and die together. Stop specific stray processes by PID or path.
- Do not commit `.env`, keystores, `keystore.properties`, service account JSON, or any API secret.
- Do not touch files outside the task scope. Leave unrelated untracked files and dirty working
  tree files alone unless asked.
- Android builds are memory heavy. Run one Gradle build at a time with bounded heap and workers.
- Database operations on the live project are real. Verify SQL before running it and prefer
  idempotent migrations.
