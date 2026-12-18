# Operations runbook

This is the day-to-day guide for the Owner, admins and maintainers of the Engineering India RBU
site and admin system. It covers routine tasks, account management, recovery, monitoring and
known limitations.

## System at a glance

| Surface | Who uses it | URL |
|---|---|---|
| Public website | Visitors, no login | `https://rbu-nagpur-engineering-india.vercel.app` |
| Admin PWA | Admins and Owner (Google sign-in) | `https://rbu-nagpur-admin.vercel.app` |
| Android app | Admins and Owner (Google sign-in) | EI Admin APK, package `in.rbu.eiadmin` |
| API | Called by the admin app; public feeds exist too | `https://rbu-nagpur-api.vercel.app` |
| Supabase dashboard | Owner / maintainers | Project `oyqaczokmcryycxbwjia` |

Roles:

- **Owner:** everything. Approves or rejects submissions, publishes directly, manages roles,
  invites, bans, deletes content, reads audit logs.
- **Admin:** submits events, team profiles and candidates; tracks own submissions; reads own
  notifications; edits own display name.
- **User:** signed in with an eligible account but no admin grant yet; sees a lock card and
  can only view account settings and notifications.

## Routine tasks

### Invite a new admin or Owner

1. Sign in to the admin app or open the Android app as an Owner.
2. Open the **Accounts** tab.
3. In **Invite a new admin**, enter the person's eligible email address, optional full name and
   role (`admin` or `owner`).
4. Tap **Create invite link**. Copy or share the link. It is shown once.
   - Admin links expire after 7 days.
   - Owner links expire after 2 days.
   - Only one pending invite per email can exist. Delete the previous pending invite first if you
     need to reissue one.
5. Send the link to the person (WhatsApp or email is fine).
6. The person opens the link, taps **Continue with Google**, chooses their eligible Google
   account and accepts. They are signed in with the chosen role immediately.
7. Confirm the invite disappears from Pending invites and the account appears under Existing
   accounts.

If the person taps **Not now**, the invite stays valid until expiry or revocation. They can reopen
the link later. If they use the wrong Google account, **Use a different account** returns them to
sign-in while keeping the invite token.

To revoke an invite before acceptance, tap **Revoke** next to it in Pending invites. Fallback via
API: `DELETE /users/invites/:id` with an Owner token.

### Submit content (Admin)

In the admin app or Android app, open **Submit**:

- **Event:** title, description, venue, start date/time, optional end date/time, optional photo.
  For an event that already happened, turn on **This is a past event** before choosing a past
  date. The date must be between 2020-01-01 and five years from now, and the end must not be
  before the start. Photo is compressed on the device (1600 px long edge, 480 px thumbnail),
  uploaded to `content-images`, and then the event is sent to the Owner.
- **Team profile:** name, role title, year, branch, sort order (lower appears first), optional
  square-cropped photo (800 px max, 240 px thumbnail), email, LinkedIn and Instagram URLs.
- **Candidate (junior):** full name, email, phone, college, year, branch, interests. Candidates
  contain personal data. Creating one marks it `pending` and immediately opens an approval.

Every successful submission shows `Sent to the owner for approval.` Owners receive a push and an
in-app notification titled `New approval requested` (or `New candidate registered`).

### Review and approve or reject (Owner)

1. Open the **Approvals** tab. Pending items are listed with submitter, title, event date and
   venue, image thumbnail and description.
2. Optionally type a comment (the submitter sees it in the decision notification).
3. Tap **Approve and publish** or **Reject**.
   - Approving an event publishes it. It appears on the public Events page immediately, under
     Upcoming if `starts_at` is in the future or Past otherwise. The app shows which bucket it
     landed in.
   - Approving a team profile publishes it to the public Team page.
   - Approving a candidate sets it to `approved`, records the reviewer, and creates a draft team
     profile (`Coordinator`, same year and branch) if no team member with the same email exists.
   - Rejecting sets the item to `rejected`. The submitter can fix and resubmit.
4. If two Owners act on the same submission, the second gets `This submission was already
   decided` and the queue refreshes. If the subject is no longer pending, the API returns
   `Subject is no longer pending (stale submission)`.

Content is live from Supabase the moment it is published. No manual deploy or cache purge is
needed. The optional `VERCEL_DEPLOY_HOOK_URL` triggers a site rebuild after approval only if it
is configured; it is not required.

### Track submissions and fix a wrong event date (Admin)

**My submissions** lists the caller's events, team profiles and candidates.

- Draft or rejected events expose **Fix date**. Toggle **Past event (already happened)** to
  unlock dates back to 2020. The preview says Upcoming or Past. Tap **Save date**.
- Draft or rejected events and team profiles expose **Submit for approval** to resubmit.
- The Owner also sees **Delete** on every row. Delete requires two taps within 4 seconds
  (`Tap again to delete`). Deleting removes the row and its uploaded images from storage on a
  best-effort basis. Approval history rows remain.

### Withdraw or edit a pending item (API only)

The admin UI does not currently expose a general edit or withdraw button for a pending item.
The API supports both:

- Withdraw a pending event, team profile or post back to draft:
  ```powershell
  Invoke-RestMethod -Method Patch `
    -Uri "https://rbu-nagpur-api.vercel.app/events/<id>" `
    -Headers @{ Authorization = "Bearer $token" } `
    -ContentType "application/json" `
    -Body (@{ status = "draft" } | ConvertTo-Json)
  ```
  The API calls `cancel_pending_approval` to delete the caller's pending approval row, and the
  item becomes editable again. Replace `events` with `team-members` or `posts` as needed.
- Edit fields with `PATCH /events/:id`, `/team-members/:id` or `/posts/:id` with any allowed
  fields. Pending items must be withdrawn to draft before editing.
- Resubmit with `POST /<path>/:id/submit`.
- Candidates: non-owners can edit only `draft` or `rejected` candidates with
  `PATCH /juniors/:id`; pending candidates are frozen. Candidates never show a resubmit button
  in the UI because they are created pending; if needed, use `POST /juniors/:id/submit`.

The get-a-token step for these manual calls: sign in to the admin app in a browser, open
developer tools, and read the session access token from local storage, or use the Supabase
dashboard's API test tools. Tokens expire; never paste them into shared documents.

### Delete content (Owner)

- In the admin app, **My submissions** has a two-tap **Delete** for the Owner on events, team
  profiles and candidates.
- API: `DELETE /events/:id`, `DELETE /team-members/:id`, `DELETE /posts/:id`,
  `DELETE /juniors/:id` with an Owner token. The API returns `{ "ok": true }` on success or 404
  if missing. Uploaded images are removed from `content-images` best-effort.
- Deleting a team member or event does not cascade to approval or notification rows. Those stay
  as history.

### Publish or update content directly (Owner)

Owners can set status directly through the API (`PATCH /<path>/:id` with `status`), for example
to publish without an approval, to unpublish by setting status back to `draft`, or to fix a
title. The database trigger allows all changes by an Owner. The admin UI does not have direct
edit forms beyond Fix date, so use the API for corrections. Always prefer the normal flow for
new content so notifications and audit remain consistent.

### Post content

Posts have full database schema, API routes (`/posts`) and a public API feed (`/public/posts`),
but no admin UI form and no block on the public website consumes them yet. Create and manage
posts with the API until a UI and website section exist.

### Check notifications

- Badge: bell icon in the admin header shows unread count, refreshed every 25 seconds while the
  app is visible and immediately on returning to the app.
- Inbox: **Notifications** tab lists the latest 100. Tapping an item marks it read and jumps to
  Approvals (for `approval.requested` as Owner) or My submissions (for `approval.decided`).
- Off-screen while app alive: Android local notification banner on channel `approvals`.
- Closed app: FCM push banner on channel `approvals` (requires backend `FCM_SERVICE_ACCOUNT`
  and a registered device token). Tapping opens the Notifications tab.
- Types delivered: `approval.requested`, `approval.decided`, `role.updated`, `user.joined`.

If notifications are silent, check in this order: phone notification permission for EI Admin,
battery optimization for the app, backend `/devices` rows for the account, `FCM_SERVICE_ACCOUNT`
in Vercel, Firebase SHA-1 fingerprint for the installed APK, and the Vercel API logs for FCM
errors.

### Publish an Android update

1. Change the admin app or Android project as needed.
2. Bump `versionCode` and `versionName` in `frontend/admin/android/app/build.gradle`.
3. Update docs and commit on `main`, then push.
4. From the repository root run:
   ```powershell
   pwsh -File scripts\release-android.ps1 -Notes "What changed in this release."
   ```
   The script builds the web bundle, syncs Capacitor, builds the signed release APK with the beta
   keystore, copies it to `EI-Admin.apk` (gitignored), checks that `HEAD` matches `origin/main`,
   and publishes a GitHub Release tagged `android-v<versionName>` with the APK attached.
5. Signed-in users on older builds see an update pill and local notification, or can open
   **Account > App version > Check for updates**. **Download and install** runs the download in
   the app and opens Android's installer. If the phone has not allowed installs from EI Admin yet,
   tap **Settings** on the pill, enable **Install unknown apps** for EI Admin, and return.

To test without offering the update to everyone, publish with `-Prerelease`; installed apps ignore
prereleases. Delete the prerelease asset or create a normal release with a higher version when
ready.

## Account management (Owner)

### Change a role

In **Accounts**, use the role dropdown on a row and tap **Save**. Rules:

- The Owner cannot change their own role from the UI; the API refuses self-demotion with
  `The owner cannot demote their own account`.
- The last Owner cannot be demoted: `Cannot demote the last owner account`.
- Changing a role writes `user.role.changed` to the audit log and sends a `role.updated`
  notification to the target.

### Ban an admin

In **Accounts**, tap **Ban** on a non-owner row. Enter a reason of at least 3 characters and
confirm. The account keeps its data and role but loses access:

- Every API request returns 403 with the stored reason.
- Every database table and storage policy rejects the token through restrictive RLS.
- The admin app signs the person out on the next API interaction and shows the reason.

Ban is not deletion. Owners cannot ban themselves or another Owner. The UI does not expose an
expiry; to set a temporary ban use the API:

```powershell
Invoke-RestMethod -Method Post `
  -Uri "https://rbu-nagpur-api.vercel.app/users/<profile-id>/ban" `
  -Headers @{ Authorization = "Bearer $ownerToken" } `
  -ContentType "application/json" `
  -Body (@{ reason = "Reason text"; expires_at = "2027-01-01T00:00:00.000Z" } | ConvertTo-Json)
```

Expired bans stop blocking automatically. **Unban** in the UI or `POST /users/:id/unban`
deactivates the ban immediately. Both actions are audited (`user.banned`, `user.unbanned`).

What to do if a banned person still appears signed in on their phone: the app holds a cached
profile only until the next API call (the notification poll runs every 25 seconds). Once any call
returns 403, the app clears the session. If in doubt, ask them to reopen the app or clear app
data.

### Remove an admin

There is no delete-account button. To remove access, either set their role to `user` (they keep a
profile but lose admin tabs and staff permissions) or ban them (immediate full lockout). Because
sign-in is limited to eligible accounts, a `user` account can still see the app shell but cannot
read staff content, juniors they did not create, approvals or audit logs.

### Owner lockout and recovery

Sign-in depends entirely on Google. If the Owner loses access to their Google account:

1. Another Owner can promote a replacement from the Accounts tab, or invite a new eligible owner
   from the Accounts tab.
2. If no other Owner exists, use dashboard SQL as described in
   [authentication.md](authentication.md#owner-bootstrap-and-recovery): insert the replacement
   email into `private.owner_emails` and promote an existing profile if one exists.
3. There is no password reset path by design. The previous owner account was removed from
   `auth.users` on 2026-12-18 and the allowlist guard rejects any ineligible account. Never write
   the live allowlist or owner values into the repository or docs.

### Break-glass checks with dashboard SQL

The Supabase SQL editor is the ultimate recovery tool. Useful read-only queries:

```sql
-- Recent accounts and roles
select id, email, full_name, role, created_at
from public.profiles
order by created_at desc
limit 50;

-- Active bans
select b.user_id, p.email, b.reason, b.expires_at, b.created_at
from public.bans b
left join public.profiles p on p.id = b.user_id
where b.active
order by b.created_at desc;

-- Recent audit actions
select created_at, actor_email, action, subject_type, subject_id, metadata
from public.audit_logs
order by created_at desc
limit 50;

-- Pending approvals
select a.created_at, a.subject_type, a.subject_id, p.email as submitted_by
from public.approvals a
left join public.profiles p on p.id = a.submitted_by
where a.decision = 'pending'
order by a.created_at desc;

-- Pending invites (token hashes only, never plaintext)
select email, role, expires_at, created_at
from public.invites
where accepted_at is null
order by created_at desc;
```

## Monitoring and health

### Uptime and health checks

- API health: `GET https://rbu-nagpur-api.vercel.app/health` returns
  `{"ok":true,"service":"rbu-nagpur-engineering-india-api"}`.
- API root: `GET https://rbu-nagpur-api.vercel.app/` returns ok and an endpoint list. A 500 here
  usually means a stale deployment or missing environment variable.
- Public site and admin app are static Vercel deployments; check their URLs in a browser.
- Use a free external uptime monitor on `/health` every 5 to 10 minutes if you want to prevent
  Supabase free-tier pausing and get alerted to outages. No code change is needed.

### Logs

- Vercel project logs: deployment build logs and runtime function logs for the API. The
  `Authorization` header is redacted. 5xx errors log the full stack and return only
  `Internal server error` to clients.
- Supabase dashboard: Logs Explorer and Auth logs for sign-in failures, Database advisor for
  security warnings, Storage for bucket usage.
- Firebase Console: Cloud Messaging delivery reports for FCM.
- In-app audit log: **Audit** tab (latest 100) or `GET /audit-logs?limit=500`.

### Cost and usage

All services are on free tiers. Watch these limits:

| Service | Limit | What to do near it |
|---|---|---|
| Supabase DB | 500 MB | Content is tiny; check for unexpected rows or logs |
| Supabase Storage | 1 GB | Review `content-images`; compressed images are typically under 500 KB each |
| Supabase egress | 5 GB/month | Mostly public image views; consider smaller budgets if traffic spikes |
| Supabase idle | Pauses after about 1 week without activity | Keep-alive ping to `/health` or any Supabase query |
| Firebase Spark | FCM free | No action expected |
| Vercel Hobby | Fair-use limits | Low traffic chapter site fits comfortably |

## Backups and data export

- Supabase Free includes daily backups for a short retention window (check the dashboard for the
  current retention). Do not rely on it as the only backup.
- Before large cleanups or risky migrations:
  1. In Supabase Dashboard > Table Editor or SQL editor, export the core tables (`events`,
     `posts`, `team_members`, `juniors`, `profiles`, `approvals`, `invites`, `notifications`,
     `audit_logs`) as CSV or SQL dump.
  2. Note the migration list from `supabase/migrations/`.
  3. Keep the export private: juniors contain personal data.
- Storage objects can be downloaded from the Supabase Storage browser if needed.
- The website's static fallback content lives in git (`frontend/web`), so content history for
  static pages is in the repository history.

## Incident playbook

### Website up but live content missing

- Static fallback should still render. If live rows vanish, check `events` and `team_members` for
  `status = 'published'`.
- If Supabase is paused, resume it in the Supabase dashboard; requests resume working.
- Check the browser console for CSP or network errors; confirm the project ref has not changed.

### Admin app cannot reach API

1. Open `https://rbu-nagpur-api.vercel.app/health`.
2. If healthy, check CORS: the admin origin must be in backend `ADMIN_ORIGIN`; CORS errors appear
   in the browser console.
3. If the admin build points at `http://127.0.0.1:3100`, the Vercel admin project is missing
   `VITE_API_URL`. Set it and redeploy.
4. Check Vercel function logs for 500s. Missing `SUPABASE_URL` or `SUPABASE_ANON_KEY` causes a
   startup crash; add them and redeploy.

### Sign-in returns to the site with an error or no session

- `Unsupported provider: provider is not enabled` on the Supabase authorize URL: enable Google
  in Authentication > Providers.
- `redirect_uri_mismatch` from Google: add the Supabase callback URL to the dedicated `EI Admin`
  Google OAuth client.
- Google popup shows `Error 401: invalid_client` with `no registered origin`: add the current
  admin origin (`https://rbu-nagpur-admin.vercel.app`) to Authorized JavaScript origins of the
  `EI Admin` Google OAuth client and wait a few minutes.
- Session missing after redirect: confirm the admin origin and `in.rbu.eiadmin://auth-callback`
  are in Supabase Redirect URLs and Site URL is the admin production URL.
- Account rejected with the generic access message: confirm the person's email is eligible under
  `private.auth_config` in the live database. Do not display or log the allowlist rule.
- Banned message: check `public.bans`; unban if appropriate.

### Android notification problems

1. Confirm notification permission is granted on the phone.
2. Confirm the device token is stored: `select * from public.device_tokens order by created_at desc;`.
3. Confirm `FCM_SERVICE_ACCOUNT` is set in Vercel and the API was redeployed afterward.
4. Confirm the installed APK's signing SHA-1 is registered in Firebase (debug and release).
5. Confirm `google-services.json` matches package `in.rbu.eiadmin` and project `ei-admin-c3781`.
6. Check the API logs for FCM error text; `UNREGISTERED` tokens are deleted automatically so the
   app re-registers on next launch.

### Android update problems

- **No update shown:** confirm a non-draft, non-prerelease GitHub Release exists with a tag like
  `android-v1.9` and an attached `.apk`. The check is cached for 10 minutes; tap
  **Account > Check for updates**. Make sure the release `versionName` is higher than the installed
  one (`adb shell dumpsys package in.rbu.eiadmin | Select-String "versionName|versionCode"`).
- **Download does not start or asks for permission:** on Android 8+ enable **Install unknown apps**
  for EI Admin from the settings screen the pill opens. Check the phone's connection to GitHub.
- **Installer says app not installed or signature mismatch:** the APK was signed with a different
  keystore than the installed app. Rebuild with `C:\Users\shoun\ei-admin-beta.jks` or uninstall the
  old app once before installing.
- **GitHub API rate limit on web:** the unauthenticated releases API allows 60 requests per hour
  per IP; cached checks keep normal usage well below that. Use **Check for updates** sparingly.

### Suspected secret exposure

- If the Google client secret was exposed: rotate it in Google Cloud and update Supabase
  Authentication > Providers > Google. The secret is not stored in the repo.
- If `FCM_SERVICE_ACCOUNT` was exposed: disable the key in Google Cloud IAM / Firebase service
  accounts, generate a new key, replace the Vercel env var, redeploy.
- If a Supabase publishable key was abused: it only permits public reads through RLS, but rotate
  the publishable key if needed and update `site-config.js`, admin fallback, backend env and CSP
  if the host changes (the key value does not require CSP changes, only the URL does).
- There is no service-role key anywhere by design. If one was ever added, remove it and rotate
  it immediately.

### Vercel deployment failed

- Read the build log. Common causes: missing `VITE_API_URL` (not a failure, but wrong runtime
  config), TypeScript error in admin (`tsc --noEmit` runs in build), or wrong root directory.
- Roll back to the last good deployment from the Vercel Deployments tab if the site is broken.

## Known limitations and open tasks

- **Google OAuth end-to-end verification pending:** the dedicated `EI Admin` Google OAuth client
  is created, includes `https://rbu-nagpur-admin.vercel.app` under Authorized JavaScript origins,
  the EI Supabase Google provider is enabled with its client ID and secret, and the authorize
  endpoint returns 302 to Google. Remaining manual checks: sign in as the Owner on web and Android,
  confirm ineligible-account rejection, test invite acceptance, ban/unban and closed-app push. See
  [authentication.md](authentication.md#troubleshooting).
- **No automated tests:** rely on type checks, builds and the manual checklist in each document.
- **Posts UI absent:** posts exist only in API and database.
- **Withdraw/edit pending content is API only:** the admin UI exposes only Fix date for draft or
  rejected events.
- **Ban expiry and post-approval edits are API only.**
- **No delete-account flow:** use role change or ban.
- **Device token cleanup on logout:** the app does not call `DELETE /devices` when signing out.
  Remove stale tokens with the API if a shared device changes hands.
- **iOS:** code paths exist, but only Android has been built and tested.
- **Team page links:** some static social links are `href="#"` placeholders, and Varad Aranke
  lacks a card and photo.
- **Dead external links:** `www.vidarbhavaibhav.org` and `www.engineeringindia.co.in` do not
  currently resolve; kept as plain links.
- **Network roster:** no reliable public list of eight EI colleges was found, so the docs do not
  name them.
- **Local working tree:** `frontend/web/public/story.css` is modified, `chakra.svg` is deleted and
  `events-festival.svg` is untracked locally. They are unrelated pending artwork/CSS work and
  must be reviewed before committing.
- **Docs rule:** no em dashes in Markdown. Run the check from [README.md](README.md) before
  committing documentation.

## Quick reference

| Task | Where |
|---|---|
| Invite admin | Admin app > Accounts > Invite a new admin |
| Submit event/team/candidate | Admin app > Submit |
| Fix rejected/draft event date | Admin app > My submissions > Fix date |
| Approve, reject, publish | Admin app > Approvals |
| Read notifications | Admin app > Notifications (bell) |
| Change role, ban, unban, revoke invite | Admin app > Accounts |
| Audit trail | Admin app > Audit |
| Update own display name | Admin app > Account |
| Check for app update | Admin app > Account > App version |
| Publish an Android update | Bump version, push, run `scripts/release-android.ps1` |
| Owner bootstrap SQL | [authentication.md](authentication.md#owner-bootstrap-and-recovery) |
| API endpoints | [api.md](api.md) |
| Database queries | [database.md](database.md#common-database-tasks) |
| Deploy and env vars | [deployment.md](deployment.md) |
| Android build | [android-app.md](android-app.md) |
