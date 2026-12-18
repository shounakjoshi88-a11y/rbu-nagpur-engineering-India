# Engineering India RBU documentation

This folder holds the detailed operating and engineering documentation for the Engineering India
RBU Nagpur chapter website, admin system, Android app, API and Supabase project. The top-level
[README](../README.md) is the short tour; these documents are the reference.

Documentation rule for this repository: do not use em dashes in Markdown files. Use commas, colons,
parentheses or separate sentences instead.

## Reading order

If you are new to the project, read in this order:

1. [Architecture](architecture.md): what the parts are, how they talk to each other, and why the
   system is shaped this way.
2. [Local development](local-development.md): run the website, API and admin app on your machine.
3. [Authentication](authentication.md): Google OAuth setup, the private allowlist rule,
   invites, bans and session handling.
4. [Database](database.md): schema, triggers, functions, grants and Row Level Security.
5. [API reference](api.md): every endpoint, auth level, payload, validation rule and error.
6. [Admin app](admin-app.md) and [Android app](android-app.md): the admin PWA and the native
   wrapper.
7. [Website](website.md): public pages, scripts, artwork, motion, fonts and content rules.
8. [Deployment](deployment.md): Vercel, Supabase, Google Cloud, Firebase, branch protection and
   verification.
9. [Operations](operations.md): day-to-day runbook, common tasks, recovery and known limitations.

## Document map

| Document | Audience | Key questions answered |
|---|---|---|
| [architecture.md](architecture.md) | Everyone | What are the components? Where does data flow? Where are the security boundaries? What does it cost? What happens when a dependency is down? |
| [authentication.md](authentication.md) | Owner, developers, future maintainers | How does Google sign-in work on web and Android? What exactly enforces the domain rule? How are invites accepted? How do bans work? What should be configured in Google Cloud and Supabase? |
| [database.md](database.md) | Developers, DB admins, auditors | What tables and columns exist? What triggers guard integrity? What RLS policies apply per role? What does each migration change? |
| [api.md](api.md) | Frontend developers, integrators, testers | Which endpoints exist? What do they accept and return? What status codes and errors occur? What are the rate limits? |
| [admin-app.md](admin-app.md) | Admins, designers, developers | What does each tab do? How are images compressed? How do notifications behave? How does the loading screen work? |
| [android-app.md](android-app.md) | Android builders, testers | How is the APK built? How does the OAuth deep link work? How are system bars and refresh rate handled? How is push configured? |
| [website.md](website.md) | Content editors, designers, developers | How are pages built? How does live content work? What do the scripts do? Where do artwork and fonts come from? What are the content and accessibility rules? |
| [deployment.md](deployment.md) | Maintainers, Owner | How are the three Vercel projects configured? Which env vars are needed? How are Google Cloud, Supabase and Firebase configured? How do I verify a deploy? |
| [local-development.md](local-development.md) | Developers | How do I set up and run each app? Which ports and URLs are used? What are common issues? |
| [operations.md](operations.md) | Owner, admins, maintainers | How do I invite an admin, approve content, publish, ban someone, recover access, check health and handle incidents? |

## Deployments and projects

| Item | Value |
|---|---|
| Public website | `https://rbu-nagpur-engineering-india.vercel.app` (Vercel project `rbu-nagpur-engineering-india`, root `frontend/web`) |
| Admin app (PWA) | `https://rbu-nagpur-admin.vercel.app` (Vercel project `rbu-nagpur-admin`, root `frontend/admin`) |
| API | `https://rbu-nagpur-api.vercel.app` (Vercel project `rbu-nagpur-api`, root `backend`) |
| GitHub repository | `shounakjoshi88-a11y/rbu-nagpur-engineering-India` |
| Supabase project | `oyqaczokmcryycxbwjia` (`ap-south-1`, Free plan) |
| Firebase project | `ei-admin-c3781` (Spark plan, FCM only) |
| Android app ID | `in.rbu.eiadmin` (EI Admin, version 1.9, versionCode 10) |
| Android releases | `https://github.com/shounakjoshi88-a11y/rbu-nagpur-engineering-India/releases` (`android-v*` tags) |
| Owner account | Bootstrapped through `private.owner_emails` (seeded out of band, not in repo) |
| Email allowlist | Stored only in `private.auth_config` (seeded out of band, not in repo) |
| Running cost | $0/month on free tiers |

## Quick facts

- The public site has no login. Visitors see only `status = published` rows from `events`, `posts`
  and `team_members`, plus the public `content-images` storage bucket.
- Admin and Owner users sign in only with Google through Supabase Auth. Web prefers Google
  Identity Services ID tokens and falls back to PKCE; Android uses PKCE through a Custom Tab. No
  password login is offered in EI Admin.
- The API never uses a service-role key. It forwards the caller's Supabase JWT to PostgREST so Row
  Level Security applies to every query.
- Content flow: draft -> pending -> Owner decision -> published (or rejected). Juniors are approved
  to an `approved` state and may generate a draft team profile.
- Images are compressed in the browser or WebView before upload (events 1600 px, team 800 px
  square, with thumbnails) and lightly enhanced client-side on display.
- Notifications exist as in-app rows, an in-app heads-up banner, Android local notifications while
  the app is alive, and FCM HTTP v1 notification messages for background or closed-app delivery.
- Android updates are published as GitHub Releases (`android-v<version>` with the signed APK).
  Installed apps check for newer releases and offer a bottom update pill, local notification and
  in-app download and installer handoff; the Account tab shows the current version and update card.
- The admin app boots through the Paper Dash paper-boat loading stage with adaptive rendering for
  60 Hz and 120 Hz displays.

## Conventions

- **Statuses:** `draft`, `pending`, `approved`, `rejected`, `published`.
- **Roles:** `owner`, `admin`, `user`.
- **Approval subjects:** `event`, `post`, `team_member`, `junior`.
- **Notification types:** `approval.requested`, `approval.decided`, `role.updated`,
  `user.joined`.
- **API responses:** success responses wrap payloads in `{ "data": ... }` unless noted; errors are
  `{ "error": "message" }`.
- **Timestamps:** ISO 8601 strings in UTC from Postgres `timestamptz` columns; the admin UI converts
  to local time for display and for `datetime-local` inputs.
- **IDs:** UUID strings; invalid UUIDs return HTTP 422 before any database call.

## Keeping docs current

When changing behavior, update the matching document in the same pull request:

| Change | Update |
|---|---|
| New or changed endpoint, validation or rate limit | [api.md](api.md) |
| New migration, table, function, trigger or policy | [database.md](database.md) |
| Auth flow, domain rule, invite or ban behavior | [authentication.md](authentication.md) |
| OAuth, Vercel, Supabase, Firebase or Android build setup | [deployment.md](deployment.md), [authentication.md](authentication.md), [android-app.md](android-app.md) |
| Admin screen, notification or loading behavior | [admin-app.md](admin-app.md) |
| Public page, script, artwork or content rule | [website.md](website.md) |
| New env var or local setup step | [local-development.md](local-development.md), [deployment.md](deployment.md) |

Run an em dash check before committing docs:

```powershell
Get-ChildItem -Recurse -File -Include *.md |
  Where-Object { $_.FullName -notmatch "node_modules" } |
  ForEach-Object {
    $n = ([regex]::Matches((Get-Content $_.FullName -Raw), [char]0x2014)).Count
    if ($n -gt 0) { "$($_.FullName): $n" }
  }
```
