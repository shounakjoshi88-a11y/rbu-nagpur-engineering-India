# Authentication, access control and accounts

EI Admin uses Google sign-in through Supabase Auth. There are no passwords, no password reset
emails and no public accounts on the website. Only Google accounts that pass the private
server-side allowlist can use the admin system. The allowlist values live only in the live
database's `private` schema and are intentionally not written in this repository, the client
bundle, API code, error messages or documentation. Enforcement happens in PostgreSQL as the final
authority, with the Fastify API checking the database result on every request.

## Summary of rules

| Rule | Where it is enforced |
|---|---|
| Only eligible email addresses | `is_allowed_email()` reads `private.auth_config`; `auth.users` trigger, `is_allowed_user()`, API middleware and restrictive RLS |
| Owner role bootstrap | `private.owner_emails` table (seeded out of band) and `handle_new_user()` trigger |
| Legacy owner account removed | Deleted from `auth.users` on 2026-12-18; migration `20261218100000_private_allowlist.sql` dropped the old public bootstrap table |
| Banned accounts lose all access | `bans` table, `api_identity()` RPC, `is_allowed_user()` and restrictive RLS |
| New admins join only through an invite or an Owner role change | `invites` trigger validation, `accept_invite()` RPC, `guard_role_change` trigger |
| Roles cannot be changed by non-owners | `guard_role_change` trigger and API role checks |
| No service-role key anywhere | Architecture rule; only the publishable key is used by clients and API |
| Generic access messages | Client, API and database never describe the eligibility rule |

## Google Cloud and Supabase setup

EI Admin uses its own dedicated Google OAuth client named `EI Admin`, separate from the rbu-pyq
client. This keeps the admin sign-in configuration, redirect URI, secret and future consent
branding under the chapter's direct control without touching rbu-pyq. The client is a **Web
application** OAuth client ID. Its client ID is:

```text
873037976099-dkaj4vp4t5397e07gea7lhu444ncqi4p.apps.googleusercontent.com
```

The client secret is not stored in this repository and must never be committed or placed in any
`VITE_*` variable. It lives only in the Supabase Google provider settings.

### 1. Google Cloud Console

In APIs and Services > Credentials > OAuth 2.0 Client IDs, click **Create OAuth client ID** and
configure:

| Field | Value |
|---|---|
| Application type | Web application |
| Name | `EI Admin` |
| Authorized JavaScript origins | `https://rbu-nagpur-admin.vercel.app` |
| Authorized redirect URIs | `https://oyqaczokmcryycxbwjia.supabase.co/auth/v1/callback` |

The authorized JavaScript origin lets the web admin app load Google Identity Services and receive
an ID token from Google's account chooser popup. The redirect URI is still required for the Android
Custom Tab flow and for the web fallback that uses Supabase OAuth with PKCE. For local web testing,
add the local dev origins (`http://localhost:5173`, `http://localhost:5174`,
`http://127.0.0.1:5173`, `http://127.0.0.1:5174`) to the same field. Google can take a few minutes
to apply origin changes. The Android app uses this same web client through Supabase, not a separate
Android OAuth client.

The OAuth consent screen belongs to the Google Cloud project containing this client. If the
client is in its own project, manage the EI Admin consent screen there. If it shares a Google
Cloud project, it shares that project's consent screen. The existing rbu-pyq client is left
unchanged.

### 2. Supabase project `oyqaczokmcryycxbwjia`

Go to Authentication > Providers > Google:

1. Enable the Google provider.
2. Paste the EI Admin client ID and client secret shown above and in Google Cloud. Do not use the
   rbu-pyq client ID or secret.
3. Save.

Go to Authentication > URL Configuration:

| Setting | Value |
|---|---|
| Site URL | `https://rbu-nagpur-admin.vercel.app` |
| Redirect URL | `https://rbu-nagpur-admin.vercel.app/**` |
| Redirect URL | `https://rbu-nagpur-admin.vercel.app` |
| Redirect URL | `http://localhost:5173/**` |
| Redirect URL | `http://localhost:5174/**` |
| Redirect URL | `http://127.0.0.1:5173/**` |
| Redirect URL | `http://127.0.0.1:5174/**` |
| Redirect URL | `in.rbu.eiadmin://auth-callback` |

The wildcard entries are convenient for local development ports. Production only needs the admin
origin and the Android custom scheme. The Android redirect uses a custom URL scheme, so Supabase
accepts it as an allowlisted redirect URL without an HTTP wildcard.

### 3. Verify the provider

A quick check from any machine:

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

When the provider is enabled and configured, the endpoint responds with HTTP 302 and a
`Location` header pointing at Google. Before enablement it returns HTTP 400 with:

```json
{"code":400,"error_code":"validation_failed","msg":"Unsupported provider: provider is not enabled"}
```

## Web sign-in flow (admin PWA)

`frontend/admin/src/lib/supabase.ts` creates the Supabase client with:

```ts
createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    flowType: "pkce",
  },
});
```

The web app prefers the Google Identity Services (GIS) ID-token flow on secure origins:

1. The login card and the invite sign-in card keep the branded **Continue with Google** button as
   the visible control.
2. `frontend/admin/src/features/auth/gis.ts` loads `https://accounts.google.com/gsi/client`,
   generates a random 32-byte nonce, hashes it with SHA-256 and calls
   `google.accounts.id.initialize` with the public web client ID (`GOOGLE_GIS_CLIENT_ID`), the
   hashed nonce, `ux_mode: "popup"`, `auto_select: false` and `use_fedcm_for_button: true`.
3. `google.accounts.id.renderButton` renders the official GIS button over the branded button. The
   official button is the click target, so clicking opens Google's account chooser while the card
   keeps its own button styling. In FedCM-supported Chrome the click uses the FedCM button flow and
   Chrome shows its native sign-in card; in other browsers the click opens the classic Google
   account chooser popup. The official button is the focusable control and `aria-hidden` plus
   `tabindex="-1"` are set on the visual fallback while GIS is active. If GIS fails to mount, the
   branded button is restored as the click target. After the button renders, the app calls
   `google.accounts.id.prompt()` once (with no moment listener), so supported Chrome can also show
   the native FedCM card on the sign-in screen itself. A skipped or dismissed prompt leaves the
   button available, and the deprecated `use_fedcm_for_prompt` flag is not used.
4. When the user chooses an account, Google returns an ID token credential to the callback. The app
   calls `supabase.auth.signInWithIdToken({ provider: "google", token: credential, nonce })` with the
   raw nonce. Supabase verifies the token with Google and creates the session.
5. `onAuthStateChange` (`SIGNED_IN`) clears any stale error flash, sets the in-memory session and
   calls `renderMain()`, which calls `GET /me`. A 401 or 403 response signs the user out locally and
   shows the API error.
6. If GIS is unavailable because the script was blocked, the context is not secure or Web Crypto is
   missing, the branded button falls back to `startGoogleSignIn()`. That calls
   `supabase.auth.signInWithOAuth` with `provider: "google"`,
   `redirectTo: ${location.origin}${location.pathname}`, and the only query parameter
   `prompt=select_account`. In the redirect flow, Google returns to Supabase's callback, Supabase
   redirects back with a PKCE `?code=...`, and `detectSessionInUrl` plus `getSession()` in `init()`
   exchange the code for a session.
7. `cleanAuthUrl()` removes `code`, `error`, `error_code`, `error_description` and `state` from the
   address bar with `history.replaceState`.

The client never sees the Google client secret. It only sends the ID token and nonce to Supabase
Auth. Eligibility is still decided by the database when `/me` calls `api_identity()`. The client
does not mirror or display the allowlist rule.

The admin Content Security Policy allows the GIS script, style, connection and frame origins:
`https://accounts.google.com/gsi/client` in `script-src`, `https://accounts.google.com/gsi/style`
in `style-src`, and `https://accounts.google.com/gsi/` in `connect-src` and `frame-src` (the
`connect-src` prefix also covers the FedCM config fetch at
`https://accounts.google.com/gsi/fedcm.json`). Native Android builds do not load GIS; they use the
Credential Manager flow below, with the Custom Tab flow as fallback.

## Android sign-in flow (EI Admin app)

On native, `startGoogleSignIn()` first tries Android Credential Manager through the local
`GoogleCredential` Capacitor plugin (`GoogleCredentialPlugin.kt`, registered in `MainActivity`):

1. The web layer creates a nonce (raw value kept for Supabase, SHA-256 hash sent to Google) and
   calls the plugin with the public web client ID (`GOOGLE_GIS_CLIENT_ID`) as `serverClientId` and
   the hashed nonce.
2. The plugin builds a Google ID option (no authorized-accounts filter, no auto-select), then calls
   `CredentialManager.getCredential`. Android shows its system account chooser sheet ("Choose an
   account for EI Admin").
3. On success the plugin returns the Google ID token and the web layer calls
   `supabase.auth.signInWithIdToken({ provider: "google", token, nonce })` with the raw nonce, the
   same exchange as web GIS. `onAuthStateChange` (`SIGNED_IN`) then loads `/me` and the panel.
4. If the user dismisses the sheet, the login screen shows the cancelled message and no other flow
   starts. Any other failure (no credential provider, no credentials, registration not yet
   propagated) falls through to the Custom Tab fallback below.

Credential Manager authorization also needs an **Android** OAuth client ID in the same Google Cloud
project as the `EI Admin` web client (named `EI Admin Android`), registered with the app package
name `in.rbu.eiadmin` and the release signing certificate SHA-1 fingerprint. Without it Play
services rejects the request ("No credentials available") and the fallback flow takes over.

### Custom Tab fallback

1. `startGoogleSignIn()` calls `supabase.auth.signInWithOAuth` with `skipBrowserRedirect: true`,
   `prompt=select_account` and `redirectTo: "in.rbu.eiadmin://auth-callback"`.
2. Supabase JS returns an authorization URL instead of navigating. The app opens it with
   `Browser.open({ url })` from `@capacitor/browser`, which shows a Chrome Custom Tab.
3. Supabase's callback redirects to `in.rbu.eiadmin://auth-callback?code=...`. Android matches the
   intent filter in `AndroidManifest.xml` (`scheme="in.rbu.eiadmin"`, `host="auth-callback"`,
   action `VIEW`, categories `DEFAULT` and `BROWSABLE`) and brings the single-task `MainActivity`
   to the front.
4. `setupNativeAuth()` registers `App.addListener("appUrlOpen", ...)` and also checks
   `App.getLaunchUrl()` for a cold launch from the deep link. URLs received before setup completes
   are queued in `pendingNativeUrls` and flushed once `nativeAuthReady` becomes true.
5. `handleAuthCallbackUrl()` de-duplicates by full URL (`handledAuthUrls`) and by code
   (`handledAuthCodes`), closes the Custom Tab with `Browser.close()`, reads `error` or `code` from
   the URL and calls `supabase.auth.exchangeCodeForSession(code)`. Success is handled by
   `onAuthStateChange` (`SIGNED_IN`), which loads `/me` and the panel.

On the Supabase side, the dedicated EI Admin Google client and callback URI are used. The custom
scheme is only the final redirect back to the app.

## What the API does with a token

Every authenticated request passes through `authenticate` in `backend/src/middleware/auth.ts`:

1. Read `Authorization: Bearer <token>`. Missing token returns 401 `Missing access token`.
2. Create a Supabase client carrying that token and call `auth.getUser(token)`. Invalid or
   expired tokens return 401 `Invalid or expired token`.
3. Call the security-definer RPC `api_identity()` with the user's token. The RPC returns
   `allowed`, `banned`, `banned_reason` and `role` based on the real `auth.users` email, the
   private allowlist and any active `bans` row. If the RPC fails, the API returns 401
   `Invalid or expired session`.
4. If `allowed` is not true, it returns 403 `You do not have access to this application.`
   If `banned` is true, it returns 403 with the stored ban reason or `Your account has been
   banned.`
5. Load `profiles` by user ID using the user-scoped client. Missing profile returns 403
   `You do not have access to this application.`
6. Attach `req.actor` with id, email, full name, role and token, and `req.db` with the user-scoped
   database client. All handlers use that client so RLS applies to every query.

Route guards:

| Guard | Allows |
|---|---|
| `[authenticate]` | Any allowed, unbanned signed-in user |
| `staffOnly` | `admin` and `owner` |
| `ownerOnly` | `owner` only |
| `requireRole("owner")` | Used directly on delete routes |

A non-owner role attempting an owner route receives 403 `Requires role: owner`.

## Database enforcement

Migrations `20261217090000_auth_domain_guard.sql`,
`20261218090000_security_audit_fixes.sql` and
`20261218100000_private_allowlist.sql` are the source of truth for these rules.

### Private allowlist configuration

Migration 10 creates the `private` schema and revokes all access from `public`, `anon`,
`authenticated` and `service_role`. It contains two tables:

- `private.auth_config` holds the eligible email domain and local-part suffix. No literal
  addresses or suffix values are committed in the repository.
- `private.owner_emails` holds the email addresses that bootstrap the Owner role on first
  Google login.

The live values are seeded out of band through dashboard SQL. The private schema is not exposed
through the Supabase API.

### Email eligibility check

`public.is_allowed_email(p_email text)` is a `stable` `security definer` function with an empty
search path. It:

1. Trims and lowercases the input and rejects empty input or whitespace.
2. Requires exactly one `@`, a non-empty local part, and a non-empty domain.
3. Reads `private.auth_config` and requires the domain to match exactly.
4. Requires the local part to end with the configured suffix and to have a non-empty prefix
   before that suffix.
5. Returns false when the configuration is missing.

Execute is revoked from `public`, `anon`, `authenticated` and `service_role`; the function is
called only from security-definer helpers and triggers.

### Auth user trigger

`guard_auth_user_email()` is a `BEFORE INSERT OR UPDATE` trigger on `auth.users`:

- On insert, the email must pass `is_allowed_email`, otherwise the trigger raises error `42501`
  with `This account is not authorised to use this application.`
- On update, changing the email to an ineligible address is rejected with the same message.

This blocks outsider accounts at the auth table even if a provider setting or future integration
tries to create one. `sync_profile_email()` keeps `profiles.email` in sync with email changes.

### Profile provisioning

`handle_new_user()` runs after insert on `auth.users`:

1. Normalise the email with `lower(trim(...))`.
2. If the email is in `private.owner_emails`, set role to `owner`, otherwise `user`.
3. Insert a `profiles` row with id, email, full name from Google metadata (or the email local
   part), and the chosen role. Conflicts on id are ignored.

The live Owner address is seeded in `private.owner_emails` out of band. The old public
`owner_emails` table was dropped by migration 10. The previous non-eligible account was removed
from `auth.users` on 2026-12-18.

### Eligibility helpers

| Function | Returns true when |
|---|---|
| `is_allowed_user()` | `auth.uid()` exists, its `auth.users.email` passes `is_allowed_email`, and there is no active, unexpired ban row |
| `is_owner()` | The caller has role `owner` in `profiles` and `is_allowed_user()` is true |
| `current_user_role()` | The caller's role, but only when `is_allowed_user()` is true; otherwise null |
| `api_identity()` | JSON with id, real auth email, role, allowed, banned and banned_reason for the API middleware |

Because `current_user_role()` returns null for banned or ineligible users, every existing
permissive RLS policy that calls it also fails for those users. On top of that, migration 8 adds a
**restrictive** policy named `allowed users only` on all ten app tables and on `storage.objects`:

```sql
create policy "allowed users only" on public.<table>
  as restrictive for all to authenticated
  using (public.is_allowed_user())
  with check (public.is_allowed_user());
```

A restrictive policy is combined with `AND`, so it cannot be bypassed by any permissive policy.

All these functions are `security definer` with `set search_path = ''`. Execute is revoked from
`public` and `anon`, and granted only to `authenticated` where needed.

## Owner bootstrap and recovery

`private.owner_emails` is a small table with a single `email` column for the addresses that
bootstrap the Owner role on first sign-in. It is not readable or writable by `anon` or
`authenticated`, and the `private` schema is not exposed through the API. Only database
migrations or dashboard SQL can change it.

To promote a different eligible account as a break-glass owner:

```sql
insert into private.owner_emails (email)
values ('<eligible-email>')
on conflict (email) do nothing;

-- If the account already signed in once and has an auth.users row:
insert into public.profiles (id, email, full_name, role)
select u.id, lower(trim(u.email)), coalesce(u.raw_user_meta_data ->> 'full_name', split_part(lower(trim(u.email)), '@', 1)), 'owner'
from auth.users u
where lower(trim(u.email)) = '<eligible-email>'
on conflict (id) do update set role = 'owner';
```

Without dashboard SQL, an existing Owner can invite another eligible account as `owner` or
promote it from the Accounts tab.

If an Owner is locked out of their Google account, another Owner must promote a replacement. There
is no password recovery path by design. Never write the live allowlist or owner values into the
repository or documentation.

## Invite flow in detail

Invites let the Owner create admin or owner accounts from a phone without holding a service-role
key.

### Creating an invite

`POST /users/invite` is Owner-only and rate-limited to 20 requests per minute.

1. The email is trimmed and must pass basic `isEmail` shape validation. The database trigger
   re-checks eligibility against the private allowlist and raises a generic error for ineligible
   addresses.
2. Role must be `admin` or `owner`; anything else returns 422 `role must be admin or owner`.
3. Full name is optional, trimmed and capped at 120 characters.
4. Expired, unaccepted invites for the same email are deleted so re-inviting works.
5. A 32-byte random token is generated with `randomBytes(32).toString("hex")` (64 hex
   characters). Only its SHA-256 hash is stored in `invites.token_hash`.
6. Expiry is 2 days for owner invites and 7 days for admin invites.
7. The response contains the created row plus `acceptPath` (`/#accept-invite=<token>`) and
   `acceptUrl` (`<first ADMIN_ORIGIN>/#accept-invite=<token>`). The plaintext token is never
   stored and cannot be retrieved later.
8. The action is audited as `user.invited`.

Database constraints and triggers on `invites`:

- `role` check allows only `admin` and `owner`.
- `token_hash` is unique.
- `invites_pending_email_unique` is a unique partial index on `lower(email)` where
  `accepted_at is null`, so only one pending invite can exist per email.
- `invites_validate_email` is a `BEFORE INSERT OR UPDATE` trigger that normalises the email and
  rejects ineligible addresses with the generic message
  `This email address is not eligible for an invite.`
- RLS allows only Owners to select, insert, update and delete invites.

### Accepting an invite

1. The invitee opens `https://rbu-nagpur-admin.vercel.app/#accept-invite=<token>` or the link
   copied from the Accounts tab.
2. `init()` reads the hash token and stores it in `localStorage` under `ei_pending_invite`, so it
   survives the Google redirect.
3. `renderAcceptInvite()` shows one of two screens:
   - Not signed in: **Continue with Google** and **Not now**.
   - Signed in: **Accept invite**, **Use a different account** and **Not now**.
4. On accept, the app calls `POST /auth/accept-invite` with `{ token }`.
5. The API checks the token is 64 hex characters, hashes it with SHA-256 and calls the
   security-definer RPC `accept_invite(p_token_hash)`.
6. `accept_invite` checks `is_allowed_user()`, reads the caller's email from `auth.users`,
   atomically claims the invite with `UPDATE ... WHERE token_hash = ... AND accepted_at IS NULL
   AND expires_at > now() AND lower(email) = caller_email`, sets the transaction-local GUC
   `app.invite_grant` to the caller's user ID, then updates the caller's profile role and full
   name.
7. `guard_role_change` permits a role change only when the caller is an Owner OR the
   `app.invite_grant` GUC equals the caller's user ID. Because the GUC is transaction-local, it
   cannot be reused later.
8. The API audits `user.invite.accepted` and notifies all Owners with `user.joined`.
9. The app clears `ei_pending_invite`, removes the hash from the URL and renders the panel with the
   new role.

**Not now** calls `dismissInvite()`, which clears the pending token from memory and
`localStorage`, removes the hash from the URL and opens the normal app view. The invite itself is
not revoked; the link still works until it expires or is revoked.

**Use a different account** signs out locally and returns to the invite sign-in screen while
keeping the token.

### Invite management

- `GET /users/invites` lists the latest 100 invites, Owner-only.
- `DELETE /users/invites/:id` revokes an unaccepted invite. Already accepted invites return 409
  `Invite was already accepted`. Revoking is audited as `user.invite.revoked`.
- The Accounts tab shows pending invites with a revoke button and accepted invites as history.

## Bans

Owners can suspend any non-owner account without deleting it.

### Banning

- UI: Accounts tab > Ban, which prompts for a reason. The API also accepts an optional future
  `expires_at`.
- Endpoint: `POST /users/:id/ban` (Owner-only, 30 requests per minute).
- Validation: valid UUID, reason trimmed length 3 to 500 characters, optional expiry must parse
  and be in the future.
- The API calls the RPC `ban_user(p_user_id, p_reason, p_expires_at)`.
- `ban_user` checks `is_owner()`, reason length 1 to 1000, that the target profile exists, that the
  target is not the caller, that the target is not an Owner, and that any expiry is in the future.
  It upserts the `bans` row with `active = true`.
- Audit action: `user.banned` with reason and expiry in metadata.

### Effects of a ban

- `is_allowed_user()` returns false while the row is active and unexpired.
- The restrictive `allowed users only` policies block every table and storage access.
- `current_user_role()` returns null and `is_owner()` returns false, so permissive policies also
  fail.
- The API rejects every authenticated request with 403 and the ban reason.
- The admin app signs out locally on that 403 and displays the reason on the login screen.

### Expiry and unban

- A ban with `expires_at` in the past is ignored by `is_allowed_user()` and omitted from
  `list_bans()`, even if `active` is still true.
- `POST /users/:id/unban` (Owner-only, 30 per minute) calls `unban_user`, which sets
  `active = false`. Audit action: `user.unbanned`.
- `GET /users` merges `list_bans()` into the accounts list as `banned`, `ban_reason` and
  `ban_expires_at`. The Accounts tab shows a status column with Ban or Unban controls.

### Ban rules

- Owners cannot ban themselves.
- Owners cannot ban another Owner.
- Banning is not deletion. The profile and content remain; access is denied until the ban is
  lifted or expires.
- Ban data is stored in `public.bans` with RLS enabled and all privileges revoked from `anon` and
  `authenticated`. Access is only through the security-definer RPCs.

## Role management

`PATCH /users/:id/role` is Owner-only.

- Accepts `owner`, `admin` or `user`.
- The Owner cannot demote their own account: 422 `The owner cannot demote their own account`.
- The API counts Owner profiles and refuses to demote the last Owner: 422 `Cannot demote the last
  owner account`. The database trigger is the hard guard and serialises owner demotions with an
  advisory transaction lock so two concurrent requests cannot remove the last two owners. The API
  check gives a clearer message.
- On success the API updates the role, audits `user.role.changed` and inserts a `role.updated`
  notification (`Your role was updated`, body `You are now an <role>.`).
- Profiles have an update RLS policy allowing self or Owner, but `guard_role_change` blocks any
  role change by a non-owner.

## Session handling in the admin app

- Supabase JS persists the session in local storage and refreshes tokens automatically.
- On a token refresh event for the same user, the in-memory session is updated without a full
  re-render.
- Sign out from the Account tab uses local scope, clears in-memory profile and tab state and
  returns to the login screen.
- If `/me` returns 401 or 403, the app clears the session locally and shows the API error.
- A stale auth error flash is cleared when an existing session is found at startup or when a new
  session is established. Errors set later by `/me` (API unreachable, ineligible account, ban) or by
  a cancelled sign-in remain visible.
- If the API is unreachable, the login screen shows a message naming the configured API base URL.
- An ineligible account that completes Google OAuth is rejected by `/me` with
  `You do not have access to this application.`, signed out locally, and shown the generic message.
  The database trigger also rejects creation of ineligible `auth.users` rows.

## Why the rbu-pyq cookie and email redaction are not reused

The rbu-pyq project binds sessions with a strict cookie and redacts emails from JWTs. EI Admin
intentionally does not copy those mechanisms:

- The EI API runs on a different origin (`rbu-nagpur-api.vercel.app`) from the admin app
  (`rbu-nagpur-admin.vercel.app`), and the Android WebView runs on `http://localhost`. Strict
  cross-origin cookies would be dropped or block the OAuth flow.
- Email redaction from JWTs would remove the email used for the database eligibility check and
  for audit display. Instead the API reads the real email through `auth.getUser()` and
  `api_identity()`, which are server-side.

The remaining boundary is short-lived Supabase JWTs, API-side checks, RLS, restrictive policies,
triggers and ban checks.

## Error messages

| Situation | Message shown |
|---|---|
| Ineligible account after Google sign-in | `You do not have access to this application.` or database trigger message `This account is not authorised to use this application.` |
| Google sign-in cancelled by user | `Google sign in was cancelled.` or `Google sign in was cancelled. Try again when you are ready.` |
| Google sign-in failed | `Google sign in failed. Please try again.` or `Could not start Google sign in. Check your connection and try again.` |
| Code exchange failed on Android | `Google sign in could not be completed. Please try again.` |
| Invite email ineligible | `This email address cannot be invited.` |
| Invite token malformed | `Invalid invite token` |
| Invite expired, used or wrong account | `Invalid or expired invite` |
| Duplicate pending invite | `This email already has a pending invite` |
| Banned account | The stored ban reason |
| Backend unreachable | `Signed in, but cannot reach the backend API at <URL>. Is it running?` |

## Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| Authorize endpoint returns 400 `Unsupported provider: provider is not enabled` | Google provider not enabled in EI Supabase project | Enable Google in Authentication > Providers and paste client ID and secret |
| Google shows `redirect_uri_mismatch` | Supabase callback URI missing from the EI Admin Google client | Add `https://oyqaczokmcryycxbwjia.supabase.co/auth/v1/callback` to the `EI Admin` web client |
| Google popup shows `Error 401: invalid_client` with `no registered origin` | Current admin origin missing from Authorized JavaScript origins of the `EI Admin` OAuth client | Add `https://rbu-nagpur-admin.vercel.app` (and local dev origins if testing locally), save, wait a few minutes and retry |
| GIS script blocked in browser console | CSP missing `accounts.google.com` or network blocked | Confirm the admin CSP allows the GIS script, style, connection and frame origins; the button falls back to the PKCE redirect when GIS fails |
| FedCM card does not appear in Chrome | Third-party sign-in setting off, prompt dismissed recently (cooldown), no Google session, or unsupported browser | The branded button still opens the account chooser; no action needed unless sign-in itself fails |
| Google sign-in returns to the site with no session | Redirect URL not allowlisted in Supabase, or `redirectTo` origin mismatch | Add the admin origin, localhost ports and `in.rbu.eiadmin://auth-callback` |
| Android sign-in opens browser but never returns | Deep link not registered or old APK installed | Confirm manifest intent filter, reinstall the APK, check `adb logcat` for the custom scheme intent |
| Login loops back to Google | Browser session is for an ineligible account and the app signs out | Use an eligible Google account or choose another account in Google |
| API returns 401 on every request | Token expired, wrong Supabase URL or key, or system clock drift | Sign out and in again; check device time; verify project URL |
| API returns 403 `Profile not found` | Auth user exists without a `profiles` row (rare provisioning issue) | Inspect `auth.users` and create the profile or re-run `handle_new_user()` logic in dashboard SQL |
| Invite says invalid or expired | Token expired, already accepted, email does not match, or wrong account | Create a new invite from the Accounts tab; use the matching Google account |
| Banned user still sees old screen | Client had cached profile until next API call | Any API call returns 403 and the app signs out; otherwise clear app data |

## Verification checklist

Run this after configuring the provider or changing auth code:

1. Authorize endpoint returns 302 with a Google `Location`, and the `EI Admin` OAuth client lists
   `https://rbu-nagpur-admin.vercel.app` under Authorized JavaScript origins.
2. Web: clicking **Continue with Google** opens Google's account chooser popup and signs in with
   the eligible Owner account. The panel opens and the Accounts and Approvals tabs are visible.
3. Web: attempt an ineligible Google account. The login screen shows the generic access message
   `You do not have access to this application.` and signs out locally.
4. Android: sign in with the same eligible account. A Custom Tab opens and returns to the
   app with a session.
5. API and database: a non-eligible or deleted account cannot authenticate; `api_identity`
   returns `allowed: false`. Only eligible accounts exist in `auth.users`.
6. Direct PostgREST writes with a non-eligible or banned JWT are rejected by RLS.
7. Owner invites an admin, the invitee accepts, and the admin sees Submit and My submissions.
8. Owner bans the admin with a reason. The admin's next request returns 403 with that reason and
   the app signs out. Unban restores access.
