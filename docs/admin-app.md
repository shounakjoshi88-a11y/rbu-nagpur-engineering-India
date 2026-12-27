# Admin app (EI Admin PWA and WebView)

EI Admin is the mobile-first app used by chapter admins and the Owner. It is a Vite + TypeScript
single-page app at `frontend/admin` deployed to `https://rbu-nagpur-admin.vercel.app`, installable
as a PWA, and wrapped as the Android app `in.rbu.eiadmin`. The public website has no login; all
signed-in work happens here.

## Source layout

| File or folder | Role |
|---|---|
| `index.html` | Shell: boot canvas and lockup, top header, `<main id="app">`, manifest and icon links |
| `src/main.ts`, `src/init.ts` | Entry point and startup: session check, auth callback cleanup, first render and boot handoff |
| `src/config.ts`, `src/state.ts`, `src/router.ts`, `src/types/` | Configuration, shared mutable state, renderer registry and shared types |
| `src/lib/` | API client, DOM and formatting helpers, platform check and Supabase client |
| `src/components/layout/` | App shell and top bar |
| `src/components/ui/` | Avatar rendering and icon markup |
| `src/features/auth/` | Google OAuth for web and Android, deep links and auth events |
| `src/features/boot/` | Paper Dash loading screen: scene, painter, progress handoff, constants and types |
| `src/features/images/` | Client-side image decode, crop, resize, WebP compression and upload |
| `src/features/notifications/` | Heads-up banner, badge polling, local notifications and FCM registration |
| `src/features/updater/` | GitHub release check, update pill, Account update card and native installer |
| `src/pages/` | One render module per tab and auth screen |
| `src/admin.css`, `src/styles/` | Stylesheet entry and the ordered style modules it imports |
| `vite.config.ts` | Vite config with `build.target: "es2017"` for older Android WebViews |
| `public/` | `mark.svg`, `mark-round.svg`, `favicon.png`, `apple-touch-icon.png`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `manifest.webmanifest`, `icons.svg`, reference images and fonts |

The source is split by responsibility instead of keeping one large module. Page modules render the
screens, feature modules own their state and timers, and the shell wires the router.

## Environment and configuration

| Variable | Default | Notes |
|---|---|---|
| `VITE_API_URL` | `http://127.0.0.1:3100` | Trailing slash stripped. Production build sets `https://rbu-nagpur-api.vercel.app` |
| `VITE_SUPABASE_URL` | `https://oyqaczokmcryycxbwjia.supabase.co` | Falls back to the project URL |
| `VITE_SUPABASE_ANON_KEY` | publishable key in source fallback | Safe to ship; RLS is the boundary |

Build command: `npm run build` runs `tsc --noEmit && vite build`. `vite.config.ts` sets
`target: "es2017"` so older Android System WebView versions can parse the bundle.

The Capacitor config at `frontend/admin/capacitor.config.ts` sets:

- `appId: "in.rbu.eiadmin"`
- `appName: "EI Admin"`
- `webDir: "dist"`
- `server.androidScheme: "http"`
- `server.cleartext: false` (production traffic is HTTPS only; `network_security_config.xml`
  permits cleartext to loopback hosts for local development)

## Boot sequence and Paper Dash loading screen

`index.html` starts with `<html class="is-booting">` and a `#boot` overlay containing a canvas, the
round EI mark with `EI Admin` / `Engineering India · RBU Nagpur`, a title, an aria-live line and a
percentage footer.

1. `init()` starts `mountPaperDash(canvas, els)` and calls `supabase.auth.getSession()`.
2. Paper Dash draws a paper boat sailing across paper waves toward a small lighthouse island
   while showing short humorous status lines:
   - `Folding the boat. Instructions were in another language.`
   - `Captain is a paperclip. We had a small budget.`
   - `A fish wants to board. It has no ticket.`
   - `Nearly there. Please nobody sneeze.`
   - `Ashore! EI Admin is ready, only slightly soggy.`
3. A progress timer (`bootProgressTimer`) tracks real readiness. The app calls `finishBoot()` when
   fonts, session restore and the first app render are ready, or after a timeout fallback so the
   app never hangs on the loading screen.
4. When progress reaches 100%, the scene holds briefly, dispatches `window.dispatchEvent(new
   Event("paperdash:done"))` and the CSS handoff removes `is-booting`, hides `#boot` and reveals
   the header and `<main>`.
5. If a pending invite token or native auth URL exists, the app routes to the invite screen or
   finishes the auth callback after boot.

### Performance design of the loading canvas

The animation was rewritten for 120 Hz phones and low-end devices:

- Every blurred or paper-cut shadow (`shadowBlur`, clip masks, paper patterns) is pre-rendered
  once into offscreen sprites and drawn flat per frame.
- Sky tones and paper grain are cached; waves are flat layered shapes; the sun is a matte
  terracotta disc with twelve paper rays.
- An adaptive quality controller chooses targets for 60 Hz or 120 Hz based on a frame-time probe.
- Quality ranges from `Q_MIN 0.45` to `Q_MAX 0.86` and drops when frame times exceed the display
  budget, then recovers when there is headroom.
- Device pixel ratio is capped at 2.5, and the ambient/surrounding decoration scales with quality.
- The animation stops when the tab is hidden or the boot overlay is gone.
- Write-only debug stats are exposed at `window.__EI_BOOT_STATS__` (fps, quality, frame counts)
  for verification on real devices.

The Android native splash uses the same paper tone and round mark, so the handoff from the system
splash to Paper Dash has no color flash.

## Authentication screens

Detailed OAuth mechanics are in [authentication.md](authentication.md). This section covers the UI
behaviour.

### Supabase client options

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

The web app prefers Google Identity Services and uses ID tokens on secure origins; Android and the
web fallback use PKCE.

### Login screen

- The login card shows the EI lockup, a short headline, the **Continue with Google** button with the
  real Google "G" icon and a compact error slot. It shows no allowlist hint or address rule.
- When the user is on the login screen, `<html>` carries the `is-auth` class, which hides the
  `.top` header. On mobile (`max-width: 760px`) `<main>` gets extra top padding
  (`calc(clamp(64px, 11vh, 120px) + env(safe-area-inset-top, 0px))`) and `.login` gets
  `margin-top: 0`, which places the card lower on the screen without duplicating the EI logo.
- Error text is short. An ineligible account sees the generic API message
  `You do not have access to this application.`
- Auth starts with Google Identity Services on secure web origins:
  - `features/auth/gis.ts` loads `https://accounts.google.com/gsi/client`, creates a random nonce,
    hashes it with SHA-256 and calls `google.accounts.id.initialize` with the hashed nonce,
    `ux_mode: "popup"`, `auto_select: false` and `use_fedcm_for_button: true`.
  - The official GIS button is rendered over the branded **Continue with Google** button, so the
    card keeps its visual style and the click opens Google's account chooser (the native FedCM
    card in supported Chrome, the classic popup elsewhere). The official button is the focusable
    control; the visual button is hidden from assistive technology while GIS is active. After the
    button renders, `google.accounts.id.prompt()` is called once (with no moment listener) so
    supported Chrome can show its native FedCM card on the sign-in screen; a skipped or dismissed
    prompt leaves the button available.
  - On credential, `signInWithGoogleCredential()` calls
    `supabase.auth.signInWithIdToken({ provider: "google", token, nonce })` with the raw nonce.
  - If GIS cannot load or is unavailable, the branded button falls back to
    `startGoogleSignIn()`.
- `startGoogleSignIn()` uses Supabase OAuth with PKCE:
  - Query parameters: `prompt=select_account` only.
  - Web fallback: `redirectTo` is `${location.origin}${location.pathname}`, browser redirects
    normally.
  - Android: `skipBrowserRedirect: true`, `redirectTo: "in.rbu.eiadmin://auth-callback"`, then
    the URL opens with `Browser.open()` from `@capacitor/browser`.
- A stale error flash is cleared when a session already exists at startup or when sign-in
  establishes a session; cancellation and `/me` errors remain visible.

### Auth callback handling

- `cleanAuthUrl()` removes `code`, `error`, `error_code`, `error_description` and `state` from the
  address bar using `history.replaceState` so a refresh does not replay a consumed code.
- `dispatchNativeUrl(url)` routes an incoming `in.rbu.eiadmin://auth-callback` URL to
  `handleAuthCallbackUrl()`.
- `pendingNativeUrls` buffers deep links that arrive before `setupNativeAuth()` finishes, and
  `handledAuthUrls` / `handledAuthCodes` de-duplicate repeated callbacks.
- `handleAuthCallbackUrl()` closes the Custom Tab, reads `error` or `code`, and exchanges the code
  with `supabase.auth.exchangeCodeForSession(code)`.
- `onAuthEvent` handles `SIGNED_IN`, `SIGNED_OUT`, `TOKEN_REFRESHED`, `INITIAL_SESSION` and
  deferred callbacks. There is no client-side email allowlist check; `/me` decides eligibility
  in the database and a 401 or 403 signs the session out locally.

### Pending invite screen

`PENDING_INVITE_KEY = "ei_pending_invite"`. When the app opens with `#accept-invite=<token>`, the
token is persisted in `localStorage` so it survives the Google redirect.

- Not signed in: screen offers **Continue with Google** and **Not now**.
- Signed in: screen offers **Accept invite**, **Use a different account** and **Not now**.
- Accept calls `POST /auth/accept-invite` with `{ token }`.
- `dismissInvite()` clears the token from memory and `localStorage`, removes the hash from the URL
  and opens the normal app view. The invite remains valid until it expires or is revoked.
- **Use a different account** signs out locally and returns to the invite sign-in screen while
  keeping the token.

## App shell and navigation

After sign-in, `renderMain()` removes `is-auth`, calls `renderTop()` and loads `/me` if the
profile is not cached. The header (`renderTop()`) contains the round EI mark and wordmark on the
left, and on the right a bell button with an unread badge (`#notif-badge`) plus a circular avatar
button showing the signed-in user's Google profile photo, with initials as a fallback when no photo
is available or the image fails to load.

Tabs by role:

| Tab | Role required | What it does |
|---|---|---|
| Submit | `admin` or `owner` | Create events, team profiles and candidates |
| My submissions | `admin` or `owner` | Track own items and approvals, withdraw or resubmit |
| Approvals | `owner` | Review and approve or reject pending submissions |
| Notifications | any signed-in user | Read in-app notifications |
| Accounts | `owner` | Invite admins/owners, revoke invites, change roles, ban/unban |
| Audit | `owner` | Browse the audit log |
| Account | any signed-in user | Edit display name, sign out |

A `user` role account that is not yet an admin sees a lock card explaining admin access is needed.
The Owner sees every tab. Tab state is held in `tab`, and `renderTab()` / `renderMain()` re-render
the view region inside `<main id="app">`.

`renderTab(token)` uses a monotonically increasing `tabRender` counter so a slow response from a
previous tab never overwrites a newer screen.

## Submit tab

`renderSubmit()` shows a segmented control with three types: Event, Team, Candidate. Each type
has its own form card. Submitting creates the item and sends it for Owner approval in one flow
(`submit: true` for content, and `POST /juniors` for candidates).

### Event form

Fields: title, description, venue, starts at, ends at, optional photo.

- Dates are entered through `datetime-local` inputs and converted to ISO strings.
- The form defaults to an upcoming date and includes a toggle for past events. Past dates are
  only accepted when the past-event toggle is explicitly enabled, which prevents accidental
  wrong-year events.
- `ends_at` must be at or after `starts_at`.
- The API validates the date range (2020-01-01 through now plus five years) and rejects anything
  outside it with a clear message.
- On success the form resets and the app shows `Sent to the owner for approval.`

### Team form

Fields: name, role title, year, branch, sort order, optional photo, email, LinkedIn URL,
Instagram URL.

- Sort order is an integer; lower values appear first on the public Team page.
- Team photos are cropped to a square and downscaled to 800 px maximum edge with a 240 px
  thumbnail.

### Candidate form

Fields: full name, email, phone, college, year, branch, interests.

- Full name is capped at 120 characters; email is validated and capped at 254 characters.
- Every other field is capped at 2,000 characters.
- `POST /juniors` immediately creates the candidate as `pending` and opens an approval with title
  `New candidate registered`.

### Form behaviour

- Forms use `novalidate` handling with custom error placement: `formError(form, message)` inserts
  or updates a `.form-alert` inside the form card and scrolls it into view.
- Submit buttons enter a busy state with a spinner and a custom label through
  `setBusy(btn, true, busyLabel)`.
- Double submission is blocked while a photo is still compressing or the button is disabled.
- If photo compression or upload fails, the error is shown in the form and the rest of the form
  state is kept.

## Image pipeline

`frontend/admin/src/features/images/` compresses photos in the browser or WebView before upload.
Nothing leaves the device uncompressed.

### Steps

1. Validate that the file is an image (JPEG, PNG or WebP accepted by the picker).
2. Decode with EXIF orientation respected. The decode path uses `createImageBitmap` where
   available and falls back to an `<img>` element.
3. Optional square crop for team photos (center crop).
4. Progressive downscale using stepped high-quality canvas scaling (`imageSmoothingQuality =
   "high"`).
5. Encode a budgeted WebP: start at quality 0.84 and step down toward the minimum until under the
   soft byte ceiling, then shrink dimensions further if still heavy.
6. Create the thumbnail from the original decoded source with its own smaller budget.
7. Ensure the thumbnail is never larger than the main image.
8. Upload main and thumbnail in parallel with `cacheControl: "31536000"`, `upsert: false`, one
   retry after a 450 ms pause.

### Budgets

| Kind | Max edge | Thumb edge | Start quality | Min quality | Soft ceiling (main) | Thumb soft ceiling | Square crop |
|---|---|---|---|---|---|---|---|
| `events` | 1600 px | 480 px | 0.84 | 0.66 | 520 KB | 95 KB | no |
| `team` | 800 px | 240 px | 0.84 | 0.68 | 260 KB | 45 KB | yes |

Thumbnail encoding starts at quality 0.78 with minimum 0.60.

### Storage path

```text
<user-id>/<events|team>/<Date.now()>-<6 random chars>.<webp|jpg>
<user-id>/<events|team>/<Date.now()>-<6 random chars>-thumb.<webp|jpg>
```

`extFor(blob)` returns `webp` when the blob MIME type includes `webp`, otherwise `jpg`. Public URLs
are built from `supabase.storage.from("content-images").getPublicUrl(path)`. The bucket allows up
to 5 MB and `image/webp`, `image/jpeg`, `image/png`; the client budgets stay well below that.

### UI feedback while uploading

`wireImage()` attaches to each file input and shows preview, compression status and upload
status. The submit button is gated while upload is in flight, and the resolved URLs are stored in
hidden fields for submission.

## My submissions tab

`renderMine(token)` loads `/events?mine=1`, `/team-members?mine=1` and `/juniors?mine=1` in
parallel and groups them into three sections: Events, Team profiles and Candidates. Each item
shows its title (or candidate name and email), a status chip (`draft`, `pending`, `approved`,
`rejected`, `published`), and the controls allowed by its state.

- **Fix date (events only):** draft or rejected events show a collapsible `Fix date` panel with a
  `Past event (already happened)` checkbox and a `datetime-local` input. The input minimum is now
  when the checkbox is off and `2020-01-01T00:00` when it is on; the maximum is always now plus
  five years. A live preview says whether saving will place the event under Upcoming or Past.
  `Save date` calls `PATCH /events/:id` with `{ starts_at }`. Saving a past date without the
  checkbox on is rejected with `That date is in the past. Turn on 'Past event' if this event
  already happened.`
- **Submit for approval:** draft or rejected events and team profiles show a
  `Submit for approval` button that calls `POST /<path>/:id/submit`. Candidates are created as
  pending through the Candidate form, so they show only status and no resubmit button in this
  view.
- **Delete (Owner only):** the Owner sees a danger `Delete` button on every item. It uses a
  two-tap arming pattern: the first tap changes the label to `Tap again to delete` for 4 seconds,
  and the second tap calls `DELETE /<path>/:id` and cleans up uploaded images.
- The tab has no general-purpose edit form. To change a pending item, the API supports
  withdrawing it to `draft` with `PATCH /<path>/:id` `{ "status": "draft" }` (which cancels the
  pending approval), but the current UI only exposes the inline date fixer.
- After resubmit, save or delete the tab refreshes and the unread badge is refreshed after delete.

## Approvals tab (Owner)

`renderApprovals(token)` lists pending submissions and decision history.

- The screen loads `/approvals?decision=pending` and shows the pending queue only. Approved and
  rejected history remains available through the API `GET /approvals?decision=approved` or
  `?decision=rejected`.
- Each approval card shows a type chip (`event`, `post`, `team_member`, `junior`), an Upcoming or
  Past chip for events, the submitter name, the subject title, event date range and venue when
  present, the thumbnail linked to the full image (with a `480w` / `1600w` srcset), and the
  description or excerpt when present.
- Each card has an optional comment input (max length 500 in the UI; the API truncates to 1,000)
  and two actions: **Approve and publish** and **Reject**. Both buttons disable while the request
  is in flight. There is no second confirmation dialog for Reject.
- On success the app shows a flash such as `Approved and published under Upcoming events.`,
  `Approved and published under Past events.`, or `Rejected. The submitter can fix it and
  resubmit.` and re-renders the queue.
- On approve, the API publishes events, posts and team profiles (`status = 'published'`,
  `published_at = now()`) or marks candidates `approved` and creates a draft team profile from
  the candidate if no team row with that email exists.
- Concurrent decisions are safe: the API claims the approval row atomically and a second Owner
  gets 409 `This submission was already decided`.
- Stale approvals (subject no longer `pending`) return 409 with a clear message.
- After a decision the list refreshes and the submitter gets an `approval.decided` notification.

## Notifications

EI Admin has four notification layers that work together so an admin hears about approvals even
when the app is closed.

### 1. In-app rows

Stored in `public.notifications` and read through `/notifications`. The Notifications tab lists
the latest 100 with unread indicators; opening the tab marks items read and clicking an item marks
it read via `POST /notifications/:id/read`. A **Mark all read** action calls
`POST /notifications/read-all`.

### 2. Unread badge and heads-up banner

`startNotifPolling()` refreshes `/notifications/unread-count` every 25 seconds while the app is
visible and pauses when `document.hidden` is true. A `visibilitychange` listener triggers an
immediate refresh when the admin returns to the app.

When the unread count rises above the seeded value and the user is not on the Notifications tab,
`showHeadsUp(latest)` displays a WhatsApp-style banner at the top of the screen (`#heads-up`):

- Round EI mark, app name `EI Admin`, `now`, title, body text and a close button.
- A progress bar animates for the 6 second auto-hide (`headsUpTimer`).
- Swiping up past 26 pixels or tapping close hides it immediately.
- Styled to look like a clean system notification card with `aria-live="polite"`.

### 3. Local notifications while the app is alive (Android)

`ensureLocalNotifications()` requests permission and creates the Android channel `approvals`
(importance 5, visibility 1, vibration, lights `#92432e`, default sound). When the poller finds a
new unread notification and `document.visibilityState` is not `visible`, `fireLocalNotification(n)`
schedules a local notification using the monochrome `ic_stat_ei` small icon, terracotta icon color
`#92432e`, the notification title and body, and `autoCancel: true`. A numeric notification ID is
derived from the first 8 hex characters of the notification UUID. Tapping it opens the
Notifications tab via the `localNotificationActionPerformed` listener. Local update notifications
carry `extra.updateTag` and open the Account tab instead. While the app is visible in the
foreground, the in-app heads-up banner is shown instead.

### 4. FCM push (Android, background and closed app)

On native platforms, `setupPushNotifications()` runs once per app launch:

1. Check and request `PushNotifications` permission.
2. Create channel `approvals` with importance 5, vibration and terracotta light.
3. Listen for `registration` and `POST /devices` with `{ token, platform }`.
4. Listen for `registrationError`, `pushNotificationReceived` (foreground: refresh badge and show
   heads-up) and `pushNotificationActionPerformed` (tap: open Notifications tab and refresh).
5. Call `PushNotifications.register()`.

The backend sends FCM HTTP v1 high-priority notification messages through
`sendPushToUsers()`. Each message includes an Android notification channel `approvals`, sound,
vibration pattern, `PRIORITY_MAX`, `tag` based on subject type and ID, and the notification
title/body. Device tokens are stored in `public.device_tokens` up to 20 tokens per fan-out query.
If a token returns `UNREGISTERED` or `INVALID_ARGUMENT`, `sendPushToUsers()` removes it from the
table. FCM failures never block the API response.

The app does not currently call `DELETE /devices` on sign-out, so a device token stays associated
with the last signed-in account until the token changes or is removed. Use the `DELETE /devices`
endpoint manually if a shared phone must stop receiving an account's pushes.

## Accounts tab (Owner)

`renderUsers(token)` loads `/users` and `/users/invites` in parallel.

### Invite card

- Inputs: email, full name (optional), role (`admin` or `owner`).
- Client validation checks email shape and role; the placeholder is generic. Eligibility is
  enforced by the database trigger and the API returns a generic message for ineligible addresses.
- On success the card shows the invite link with **Copy link** and **Share** where the Web Share
  API is available. The link format is
  `https://rbu-nagpur-admin.vercel.app/#accept-invite=<64 hex chars>`.
- Admin links expire in 7 days; owner links expire in 2 days.
- Pending invites are listed with email, role, expiry and a **Revoke** button
  (`DELETE /users/invites/:id`). Accepted invites appear as history.

### Accounts list

A table lists each account with Name, Email, Role, Status and an actions cell. The signed-in
Owner's row carries a `You` badge and a disabled role select with no Save button.

- **Role select + Save:** a `<select>` with `owner`, `admin`, `user` and a `Save` button calls
  `PATCH /users/:id/role`. The Owner cannot change their own role from the UI (the API also
  refuses self-demotion), and the last Owner cannot be demoted.
- **Status:** active accounts show an `active` chip; banned accounts show a `banned` chip whose
  `title` is the stored ban reason.
- **Ban:** shown only on rows that are not the caller and not an Owner. It prompts for a reason
  with `window.prompt`, rejects reasons shorter than 3 characters client-side, asks for
  confirmation with `window.confirm`, and calls `POST /users/:id/ban` with `{ reason }`. The UI
  does not expose an expiry field even though the API accepts an optional `expires_at`.
- **Unban:** replaces Ban on a banned row and calls `POST /users/:id/unban`.
- Self-row actions show a muted dash. Owners cannot ban themselves or another Owner; the API and
  database enforce this too.

## Audit tab (Owner)

`renderAudit(token)` calls `GET /audit-logs?limit=100` (the API allows 1 to 500). A table lists
Time, Actor email, Action as a pill and Subject type. It is labelled as the latest 100 actions
across submissions, approvals and accounts. Common action names are listed in
[api.md](api.md#audit-actions-written-by-the-api).

## In-app updates

The app version is injected at build time from `android/app/build.gradle` `versionName`
(`__APP_VERSION__` in `vite.config.ts`) and confirmed on Android through `App.getInfo()`. The
updater state lives in `src/features/updater/index.ts` (`checkForAppUpdate`, `renderUpdatePill`,
`refreshAccountUpdateCard`, `startUpdateInstall`, `handleUpdaterResume`) and talks to the local
`AppUpdater` Capacitor plugin defined in `AppUpdaterPlugin.java`.

- **Source:** the newest non-draft, non-prerelease GitHub Release tagged `android-v<version>` with
  an `.apk` asset. The request goes to GitHub's public releases API and is cached in
  `localStorage` (`ei_update_cache_v1`) for 10 minutes.
- **Triggers:** after sign-in, on returning to the foreground and every 30 minutes while visible.
  A failed background check is silent; **Check for updates** in Account forces a fresh check and
  shows errors.
- **Pill:** on Android, when the release version is newer than the installed version, `#update-pill`
  is fixed above the bottom edge on every tab except Account. It shows the version, a progress bar
  while downloading and actions for Install, Retry, Settings or Installer. Dismissal is stored in
  `sessionStorage` (`ei_update_dismissed_v1`) for the current session.
- **Local notification:** the first time a newer release tag is seen on Android, a local
  notification on channel `approvals` says `EI Admin <version> is ready to install`. Tapping it
  opens the Account tab. The last announced tag is stored in `ei_update_notified_v1`.
- **Account card:** shows `EI Admin <version>`, Android app or Web admin, either the latest-version
  message or the release card with notes, size, date, progress and status. On Android the primary
  action downloads and opens the installer through the native plugin; on the web it opens the APK
  URL in a new tab.
- **Flow controls:** the native plugin streams to `cacheDir/updates/ei-admin-<version>.apk`, emits
  progress events, and accepts only HTTPS assets on this repository's GitHub Releases path and
  redirects to GitHub release hosts. If **Install unknown apps** is off, it opens that settings
  screen and the app retries after the user returns and grants access.
- **CSP:** `connect-src` in `frontend/admin/vercel.json` allows `https://api.github.com` for the
  web build. Native builds use `CapacitorHttp`, which does not depend on WebView CORS or CSP.

## Account tab

- Shows the Google profile photo (or initials fallback), full name, email and role. The photo URL
  is read from the Supabase session `user_metadata` (`avatar_url` or `picture`), accepted only
  over HTTPS from `*.googleusercontent.com`, and falls back to initials on any error. No extra
  database column or API call is needed.
- Shows the **App version** card with the current version, latest-version or update card and the
  **Check for updates** button.
- Allows editing the display name through `PATCH /me` and saves with optimistic feedback.
- **Log out** calls `supabase.auth.signOut({ scope: "local" })`, clears the in-memory profile,
  last-rendered tab and flash state, resets the tab to Submit and returns to the login screen.
  The FCM token row remains in the database until it is removed manually or reassigned when the
  token registers to another account.

## Styling, motion and accessibility

- Palette and type follow the public site: warm paper background `#faf9f5`, charcoal ink
  `#141413`, terracotta accent `#92432e`, deep `#883d29`, Geist for UI text and Newsreader for
  display headings, all self-hosted from `/fonts/sans.woff2` and `/fonts/display.woff2`.
- Pressed states are subtle and warm. There is no brown or blue press fill, no tap highlight, and
  no heavy active background. Buttons use a small springy scale on mobile for tactile feedback.
- Tap targets are at least 44 px. Inputs use `font-size >= 16px` on mobile to avoid iOS zoom.
- The app is mobile-first with a single column under 760 px and a constrained centered column on
  larger screens.
- The top header is sticky with `env(safe-area-inset-top)` awareness.
- Icons come from `public/icons.svg`, a Lucide sprite, and the Lucide license is included at
  `public/lucide-LICENSE.txt`.
- The app avoids native alert dialogs; ban reasons use `window.prompt`, destructive deletes use
  the two-tap button pattern and bans add a `window.confirm`, and invite links have copy actions.
- Reduced motion is respected by checking `prefers-reduced-motion: reduce` in script and by the CSS
  media query for non-essential transitions.
- Forms use labels, required markers, error roles and `aria-live` for status flashes.
- The boot canvas has `role="img"` and an aria label; the progress footer is `role="progressbar"`
  with `aria-valuenow`.

## PWA manifest and icons

`public/manifest.webmanifest`:

| Field | Value |
|---|---|
| `name` | `EI Admin - Engineering India RBU Nagpur` |
| `short_name` | `EI Admin` |
| `description` | Submit events, team profiles and candidates for the Engineering India RBU Nagpur chapter. |
| `start_url` | `/` |
| `display` | `standalone` |
| `background_color` / `theme_color` | `#faf9f5` |
| Icons | `icon-192.png`, `icon-512.png`, `icon-maskable-512.png` |

The PWA stores no offline content cache; it is an online admin tool. API calls fail gracefully
with a message naming the configured API URL.

## Content Security Policy

The admin `vercel.json` sends:

```text
default-src 'self';
script-src 'self' https://accounts.google.com/gsi/client;
script-src-attr 'none';
style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style;
img-src 'self' data: blob: https://oyqaczokmcryycxbwjia.supabase.co https://*.googleusercontent.com;
connect-src 'self' https://oyqaczokmcryycxbwjia.supabase.co
  https://rbu-nagpur-api.vercel.app https://api.github.com https://accounts.google.com/gsi/;
frame-src https://accounts.google.com/gsi/;
frame-ancestors 'none'; base-uri 'self'; form-action 'self';
object-src 'none'; worker-src 'none'
```

The same CSP is injected as a `<meta http-equiv="Content-Security-Policy">` tag into production
builds by a small plugin in `frontend/admin/vite.config.ts`, because the Android WebView loads
the bundled `index.html` without HTTP response headers.

Additional headers: `Strict-Transport-Security: max-age=63072000; includeSubDomains`,
`X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`,
`Referrer-Policy: strict-origin-when-cross-origin`,
`Permissions-Policy: camera=(), microphone=(), geolocation=()`.

Notes:

- `img-src blob:` is required because the client image pipeline shows local previews from blob
  URLs before upload and compresses via canvas. `https://*.googleusercontent.com` allows Google
  account profile photos in the top bar and Account card. The Android WebView loads the same
  photo without a CSP header restriction because its assets are served locally.
- `connect-src` includes `https://api.github.com` for the web update check.
- The Google Identity Services entries allow the official GIS script, styles, callbacks and button
  iframe used by web sign-in. Native builds do not load GIS, so the same policy remains safe there.
- `script-src 'self'` with `script-src-attr 'none'` means no inline script and no inline event
  handlers. All UI rendering in `src/pages/` and shared modules escapes user data with `esc()`.
- No Google Fonts origin is needed because fonts are self-hosted.
- `worker-src 'none'` means image processing happens on the main thread; the pipeline is
  intentionally bounded and sequential.

## Accessibility and interaction details

- `html.is-auth` hides the header for login and invite screens so the card stands alone.
- The invite screen can be dismissed with **Not now**, so a visitor is never trapped.
- On the login screen, the card is positioned lower on mobile via extra top padding on `<main>`.
- Flash messages use `.msg--ok` and `.msg--error` with `role="status"` or `role="alert"`.
- Skeleton loaders are shown while Accounts and other lists load.
- Long lists and cards use semantic headings and buttons.

## Build and verification

```powershell
cd frontend/admin
npm ci
npm run build
```

The build must pass both TypeScript and Vite. For Android, see [android-app.md](android-app.md).

Manual test checklist:

1. First launch shows Paper Dash, then the login card with no duplicate EI logo and no header.
2. Login card sits lower on a narrow mobile viewport.
3. **Continue with Google** with an eligible account opens the panel.
4. An ineligible Google account shows `You do not have access to this application.` and is signed
   out.
5. Submit an event, a team profile and a candidate. All three reach My submissions as pending.
6. In My submissions, use Fix date on a draft or rejected event and confirm the Upcoming or Past
   preview matches the chosen date.
7. Owner approves an event. It appears on the public website in the correct upcoming or past
   bucket.
8. Owner rejects an item with a comment. The submitter sees the rejected state and comment.
9. Owner invites an admin. The invite link opens the invite screen, accepts, and the new admin
   sees Submit and My submissions.
10. Owner bans the admin with a reason. The admin is signed out on the next request and sees the
    reason. Unban restores access.
11. Android app closed: an approval request arrives as a system notification banner.
12. Publish a higher `android-v*` GitHub Release while an older build is installed: the update pill
    and Account card appear, Install downloads the APK, the installer opens (granting unknown-source
    install once if asked), and after installing the app reports the latest version.

## Known limitations

- Posts have API and database support but no Posts form in the admin UI.
- Public website content is read directly from Supabase; approval triggers no site deploy unless
  `VERCEL_DEPLOY_HOOK_URL` is configured (it only helps if the site caches or pre-renders).
- There is no offline queue. A submission made with no connection fails and shows an error.
- Local notifications fire only while the WebView process is alive; closed-app delivery relies on
  FCM and a registered device token.
- iOS is supported in code paths (`platform: "ios"`, Capacitor plugins) but has not been built or
  tested. The Android app is the supported native target.
