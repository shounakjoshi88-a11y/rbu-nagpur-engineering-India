# API reference

The backend is a Fastify 5 + TypeScript HTTP API in `backend/`, deployed as a Vercel serverless
function at `https://rbu-nagpur-api.vercel.app`. Every route is rewritten to `api/index.ts`, which
exports the Fastify handler built by `src/app.ts`.

## Base URL and conventions

| Environment | Base URL |
|---|---|
| Production | `https://rbu-nagpur-api.vercel.app` |
| Local default | `http://127.0.0.1:3100` (or whatever `PORT` is set to) |

- All responses are JSON.
- Success payloads are usually wrapped in `{ "data": ... }`. Some action endpoints return
  `{ "ok": true }` or fields next to `data`.
- Errors use `{ "error": "message" }`.
- UUID path parameters are validated before database access. Invalid UUIDs return 422 `Invalid id`.
- Timestamps are ISO 8601 strings from Postgres `timestamptz`; send ISO strings from clients.
- Authenticated requests use `Authorization: Bearer <supabase access token>`.
- The API never uses a service-role key. Public routes use an anon Supabase client. Authenticated
  routes create a Supabase client with the caller's JWT and every query runs under RLS.

## Authentication levels

| Label | Meaning |
|---|---|
| Public | No token needed; anon role, RLS shows published rows only |
| Auth | Any eligible, unbanned signed-in user; see [authentication.md](authentication.md) |
| Staff | Role `admin` or `owner` |
| Owner | Role `owner` only |

Failure responses before a handler runs:

| Status | Body | When |
|---|---|---|
| 401 | `{"error":"Missing access token"}` | No `Authorization: Bearer` header |
| 401 | `{"error":"Invalid or expired token"}` | Supabase rejects the token |
| 401 | `{"error":"Invalid or expired session"}` | `api_identity()` RPC failed or returned no identity |
| 403 | `{"error":"You do not have access to this application."}` | Auth email is ineligible under the private allowlist, or no profile exists |
| 403 | `{"error":"<ban reason>"}` | Active unexpired ban exists |
| 403 | `{"error":"Requires role: owner"}` | Route needs a higher role |

## Global behavior

| Concern | Behavior |
|---|---|
| Body limit | 256 KB JSON |
| Rate limit | Global 300 requests per minute per IP (`@fastify/rate-limit`) |
| Targeted limits | Invite create 20/min, invite accept 10/min, ban and unban 30/min |
| CORS | Origin allowlist from `ADMIN_ORIGIN` (comma-separated); methods `GET`, `HEAD`, `POST`, `PATCH`, `DELETE`, `OPTIONS` |
| Helmet | Security headers enabled globally |
| Logging | Fastify logger with `req.headers.authorization` redacted |
| Error handling | 4xx errors return `{ "error": message }`. 5xx errors log the full error and return `{ "error": "Internal server error" }` |
| Trust proxy | `TRUST_PROXY=true` enables Fastify `trustProxy`; required on Vercel for correct client IPs in rate limiting |
| Database errors | Mapped by `dbMsg`: `23505` to `Conflict: duplicate value`, `42501` to `Forbidden by database policy`, `P0001`/`425P01` to the database message, `22P02` to `Invalid value format`, everything else to `Database error` |

Rate limit exceeded returns HTTP 429 from `@fastify/rate-limit`.

## Service routes

### `GET /`

Public. Returns service metadata.

```json
{
  "ok": true,
  "service": "rbu-nagpur-engineering-india-api",
  "endpoints": ["/health", "/public/events", "/public/posts", "/public/team"]
}
```

### `GET /health`

Public. Returns `{"ok":true,"service":"rbu-nagpur-engineering-india-api"}`.

## Public routes

Public routes use the anon Supabase client and return only `status = 'published'` rows. Every
response carries:

```http
Cache-Control: public, max-age=60, s-maxage=60, stale-while-revalidate=300
```

### `GET /public/events`

Returns up to 100 published events ordered by `starts_at` descending, nulls last.

Selected columns: `id, title, slug, description, venue, starts_at, ends_at, image_url,
image_thumb_url, published_at, created_at`.

### `GET /public/posts`

Returns up to 100 published posts ordered by `published_at` descending, nulls last.

Selected columns: `id, title, slug, excerpt, image_url, image_thumb_url, published_at,
created_at`.

### `GET /public/team`

Returns up to 200 published team members ordered by `sort_order` ascending, then `created_at`
ascending.

Selected columns: `id, name, role_title, year, branch, photo_url, photo_thumb_url, sort_order,
published_at`.

The public website reads Supabase directly with the publishable key rather than calling these
routes, but the responses are identical in shape and RLS scope.

## Content routes

Three tables share the generic content module (`backend/src/modules/content/`):

| Path | Table | Subject type | Title field | Order | Required field |
|---|---|---|---|---|---|
| `/events` | `events` | `event` | `title` | `starts_at` desc | `starts_at` |
| `/posts` | `posts` | `post` | `title` | `created_at` desc | none |
| `/team-members` | `team_members` | `team_member` | `name` | `sort_order` asc | none |

### Allowed fields

| Path | Fields accepted on create and update |
|---|---|
| `/events` | `title`, `slug`, `description`, `venue`, `starts_at`, `ends_at`, `image_url`, `image_thumb_url` |
| `/posts` | `title`, `slug`, `excerpt`, `body`, `image_url`, `image_thumb_url` |
| `/team-members` | `name`, `role_title`, `year`, `branch`, `photo_url`, `photo_thumb_url`, `email`, `linkedin_url`, `instagram_url`, `sort_order` |

Any other field is ignored. `status` is handled separately and only an Owner can set it directly.
`created_by` is always set by the server from the token and is not accepted from the client.

### Validation rules

`validateRow` applies to every content create and update:

| Field or rule | Limit |
|---|---|
| `title` or `name` | Required on create; when present on update, must be a non-empty string; trimmed length at most 200 |
| `description`, `body` | String length at most 20,000 characters |
| Other string fields | Length at most 2,000 characters |
| `starts_at`, `ends_at` | If not null, must parse as a date-time and fall between `2020-01-01T00:00:00Z` and now plus 5 years (5 * 365.25 days) |
| `starts_at` on events | Required on create, and required non-empty if present on update |
| `ends_at` vs `starts_at` | If both are present, `ends_at` must be at or after `starts_at` |
| `sort_order` | Must be an integer from 0 to 100000 |
| Other non-string values | Rejected with `<field> must be a string` unless null or undefined |

Additional behavior:

- **Slug:** for events and posts, `slug` is generated with `slugify`: lowercase, non-alphanumeric
  runs replaced with `-`, leading and trailing hyphens removed, capped at 80 characters, fallback
  `item`. If the client sends `slug`, it is slugified the same way. On a unique conflict (`23505`),
  the API retries up to 5 times with a random 4-digit suffix `-1000` to `-9999`. Posts do not
  currently retry because their unique slug conflicts still use the same loop via `hasSlug`.
- **Unknown status filter:** `GET` accepts `?status=` only from `draft`, `pending`, `approved`,
  `rejected`, `published`; anything else returns 422 `Invalid status filter`.

### `POST /events`, `POST /posts`, `POST /team-members`

Auth: Staff. Creates a row with `created_by` set to the caller and `status` left at its default
`draft` unless `submit: true` is sent.

Request body is the allowed fields, plus optional `submit: boolean`.

Without `submit`:

- Response 201: `{ "data": { ...row } }`
- Audit action: `<subjectType>.created` with the title in metadata.

With `submit: true` (one-request create and submit):

1. Insert the row as draft.
2. Update the row to `status = 'pending'`.
3. Insert an `approvals` row with `decision = 'pending'`, `submitted_by = caller`.
4. If approval insert fails, revert the content row to `draft` and return 400 with the database
   error. The created row remains in draft.
5. Insert notifications for every Owner except the caller with type `approval.requested`, title
   `New approval requested`, body `<title> was submitted by <actor email>.`
6. Write audit `<subjectType>.submitted` with `approvalId` and title.
7. Response 201: `{ "data": { ...createdRow, "status": "pending" }, "approval": { ...approval } }`.

### `GET /events`, `GET /posts`, `GET /team-members`

Auth: Staff. Lists up to 200 rows ordered by the table's order column.

Query parameters:

| Parameter | Meaning |
|---|---|
| `status` | Optional content status filter |
| `mine=1` | Optional filter `created_by = caller` |

Response: `{ "data": [ ...rows ] }`. RLS still restricts what a caller can see; staff see all
rows in these content tables.

### `GET /events/:id`, `GET /posts/:id`, `GET /team-members/:id`

Auth: Staff. Returns one row or 404 `Not found`. Invalid UUID returns 422 `Invalid id`.

Response: `{ "data": { ...row } }`.

### `PATCH /events/:id`, `PATCH /posts/:id`, `PATCH /team-members/:id`

Auth: Staff. Updates whitelisted fields on an existing row.

Behavior:

1. Validate UUID; fetch the current row's status. Missing row returns 404 `Not found`.
2. Pick allowed fields from the body. If `slug` is in the update, it must be a string and is
   slugified.
3. Validate picked fields with `validateRow` (not a create, so title is optional, but required
   fields such as `starts_at` must be non-empty if supplied).
4. If `status` is in the body:
   - Non-owner returns 403 `Only the owner can change status directly; submit for approval
     instead`.
   - Status must be in `CONTENT_STATUSES`, otherwise 422 `Invalid status`.
   - Setting `published` also sets `published_at` to now.
5. Non-owner restrictions based on the current status:
   - Current `published` or `approved`: 403 `Published content can only be edited by the owner`.
   - Current `pending` and `body.status` is not `draft`: 403 `Pending content is frozen; revert to
     draft to edit`.
6. No remaining fields returns 422 `No updatable fields provided`.
7. Update the row as the caller; database trigger `guard_status_change` enforces the same rules
   and also blocks content edits while pending unless status goes back to draft.
8. If the row was `pending` and the update sets `status = 'draft'`, call
   `cancel_pending_approval(subject_type, id)` to delete the caller's pending approval.
9. Audit `<subjectType>.updated` with `{ fields: [...] }`.
10. Response 200: `{ "data": { ...updatedRow } }`.

Withdrawing a pending submission is therefore `PATCH /events/:id` with `{ "status": "draft" }` as
the submitter. The pending approval row is removed and the admin can edit and resubmit.

### `DELETE /events/:id`, `DELETE /posts/:id`, `DELETE /team-members/:id`

Auth: Owner. Deletes the row and cleans up images.

1. Validate UUID; fetch the full existing row. Missing returns 404 `Not found`.
2. Delete the row as the caller and select its id. If nothing deleted, return 404 `Not found`.
3. Extract Supabase Storage object paths from any column matching `/(image|photo).*_url$/`
   whose value matches `/storage/v1/object/(public|sign)/content-images/<path>`. Decode URL
   encoding. Remove those objects from `content-images` on a best-effort basis; failures are
   ignored.
4. Audit `<subjectType>.deleted` with the title in metadata.
5. Response 200: `{ "ok": true }`.

Pending or historical approval rows for the deleted subject are not cascade-deleted.

### `POST /events/:id/submit`, `POST /posts/:id/submit`, `POST /team-members/:id/submit`

Auth: Staff. Submits an existing draft or rejected row for Owner approval.

1. Validate UUID. Fetch the title field, status and required fields. Missing row returns 404
   `Not found`.
2. Missing required fields return 422 `<field> is required before submitting`.
3. If a pending approval already exists for this subject, return 200
   `{ "data": { ...existingApproval }, "alreadyPending": true }` without changing anything.
4. Status must be `draft` or `rejected`; otherwise return 409 `Cannot submit content in status
   '<status>'`.
5. Update status to `pending`.
6. Insert a pending approval. On failure, revert to `draft` and return 400.
7. Notify Owners with `approval.requested`, title `New approval requested`.
8. Audit `<subjectType>.submitted`.
9. Response 201: `{ "data": { ...approval } }`.

## Junior routes

Candidate registrations contain personal data. The API scopes reads for non-owners to their own
registrations.

### Fields

`full_name`, `email`, `phone`, `college`, `year`, `branch`, `interests`.

### `POST /juniors`

Auth: Staff. Creates a candidate in `pending` and opens an approval immediately.

Validation:

- `full_name`: non-empty string, trimmed length at most 120.
- `email`: valid email matching `/^[^\s@]+@[^\s@]+\.[^\s@]+$/`, length at most 254.
- Every field in the list, if present and not null, must be a string of at most 2,000 characters.

Flow:

1. Insert row with `status = 'pending'`, `created_by = caller`.
2. Insert pending approval with `subject_type = 'junior'`.
3. If the approval insert fails, return 400 with the database error. The junior row is not
   removed.
4. Notify Owners: `approval.requested`, title `New candidate registered`, body
   `<full_name> (<email>) was registered by <actor email>.`
5. Audit `junior.registered`.
6. Response 201: `{ "data": { ...junior }, "approval": { ...approval } }`.

### `GET /juniors`

Auth: Staff. Returns up to 200 candidates ordered by `created_at` descending.

- The Owner sees all rows.
- Non-owners are always filtered to `created_by = caller`.
- `?status=` filters by content status.

Response: `{ "data": [ ...rows ] }`.

### `GET /juniors/:id`

Auth: Staff. Returns one candidate. Non-owners requesting a candidate they did not create receive
404 `Not found` to avoid revealing existence.

### `PATCH /juniors/:id`

Auth: Staff. Updates allowed candidate fields.

- Missing row returns 404.
- Non-owners may edit only rows whose current status is `draft` or `rejected`; otherwise 403
  `Only draft/rejected candidates can be edited; pending ones are frozen`.
- If `email` is supplied, it must pass `isEmail`.
- At least one allowed field must be present, otherwise 422 `No updatable fields provided`.
- Owners can edit any status, subject to database triggers.
- Audit `junior.updated` with `{ fields: [...] }`.
- Response 200: `{ "data": { ...updated } }`.

### `DELETE /juniors/:id`

Auth: Owner. Deletes the candidate and audits `junior.deleted`. Returns `{ "ok": true }` or 404
`Not found`.

### `POST /juniors/:id/submit`

Auth: Staff. Resubmits a draft or rejected candidate.

1. If a pending approval exists, returns 200 with `alreadyPending: true`.
2. Load the junior; missing returns 404 `Junior not found`.
3. Status `approved` or `published` returns 409 `This candidate was already approved`.
4. Update status to `pending`, insert a pending approval.
5. Notify Owners: `approval.requested`, title `Candidate resubmitted`.
6. Audit `junior.resubmitted`.
7. Response 201: `{ "data": { ...approval } }`.

## Approval routes

### `GET /approvals`

Auth: Owner. Returns the approval queue or decision history, up to 200 rows, newest first.

Query: `decision` optional, one of `pending`, `approved`, `rejected`. Anything else returns 422
`Invalid decision filter`.

Select includes `submitter:profiles!approvals_submitted_by_fkey(email, full_name, role)`.

Each row is enriched with details fetched in one batched query per subject type:

| Added field | Source |
|---|---|
| `subject_title` | `events.title`, `posts.title`, `team_members.name` or `juniors.full_name` |
| `subject_image_url` | `image_url` or `photo_url` |
| `subject_image_thumb_url` | `image_thumb_url` or `photo_thumb_url` |
| `subject_description` | `description` or `excerpt` |
| `subject_starts_at`, `subject_ends_at` | Event dates if present |
| `subject_venue` | Event venue if present |

Response: `{ "data": [ ...enrichedApprovals ] }`.

### `GET /approvals/mine`

Auth: Staff. Returns up to 200 approvals where `submitted_by = caller`, newest first.

Response: `{ "data": [ ...approvals ] }`.

### `POST /approvals/:id/decide`

Auth: Owner. Approves or rejects a pending submission.

Body:

```json
{ "decision": "approved", "comment": "Optional note for the submitter" }
```

Validation:

- Invalid UUID returns 422 `Invalid id`.
- `decision` must be `approved` or `rejected`; otherwise 422
  `decision must be 'approved' or 'rejected'`.
- `comment` is truncated to 1,000 characters if it is a string, otherwise stored as null.

Flow:

1. Fetch the approval by ID. Missing returns 404 `Approval not found`.
2. Map `subject_type` to `events`, `posts`, `team_members` or `juniors`. Unknown type returns 422
   `Unknown subject_type: <type>`.
3. Fetch the subject. Missing returns 404 `Subject not found`.
4. If the subject status is not `pending`, return 409
   `Subject is no longer pending (stale submission)`.
5. Atomically claim the approval with
   `UPDATE approvals SET decision, reviewer_id, comment, decided_at WHERE id = id AND decision =
   'pending' RETURNING *`. If nothing was updated, return 409
   `This submission was already decided`. This makes concurrent owner decisions safe.
6. Update the subject:
   - Approved event, post or team member: `status = 'published'`, `published_at = now()`.
   - Approved junior: `status = 'approved'`, `reviewed_by = owner ID`.
   - Rejected: `status = 'rejected'`.
7. If an approved junior has no existing `team_members` row with the same email, insert a draft
   team profile:
   `name = junior.full_name`, `role_title = 'Coordinator'`, `year = junior.year`,
   `branch = junior.branch`, `status = 'draft'`, `created_by = approval.submitted_by`.
8. Audit `approval.decided` with subject type, subject ID and metadata
   `{ approvalId, decision }`.
9. If the submitter is someone other than the deciding Owner, notify them: type
   `approval.decided`, title `Approved` or `Rejected`, body `<title or subject type> was
   <decision>.`
10. On approval only, call `notifyPublish(subject_type, subject_id)` in the background. It posts to
    `VERCEL_DEPLOY_HOOK_URL` if that env var is set, otherwise does nothing.
11. Response 200: `{ "data": { ...decidedApproval } }`.

## User and account routes

### `GET /me`

Auth: Any. Returns the caller's full `profiles` row.

Response: `{ "data": { id, email, full_name, role, created_at, updated_at } }`. Missing profile
returns 404 `Profile not found`.

### `PATCH /me`

Auth: Any. Updates only `full_name`.

- `full_name` must be a non-empty string; otherwise 422 `full_name is required`.
- Trimmed before saving.
- Audit `profile.updated`.
- Response: `{ "data": { ...updatedProfile } }`.

### `GET /users`

Auth: Owner. Returns up to 200 profiles ordered by `created_at` descending, each merged with active
ban data from `list_bans()`:

```json
{
  "data": [
    {
      "id": "uuid",
      "email": "user@example.com",
      "full_name": "Name",
      "role": "admin",
      "created_at": "2026-12-17T10:00:00.000Z",
      "updated_at": "2026-12-17T10:00:00.000Z",
      "banned": false,
      "ban_reason": null,
      "ban_expires_at": null
    }
  ]
}
```

### `POST /users/:id/ban`

Auth: Owner. Rate limit 30 per minute.

Body: `{ "reason": "required, 3 to 500 characters", "expires_at": "optional ISO date in the future" }`.

Validation:

- Invalid UUID returns 422 `Invalid id`.
- Reason must be a trimmed string of length 3 to 500, otherwise 422 `A ban reason between 3 and 500
  characters is required`.
- If `expires_at` is provided and not empty, it must be a parseable string in the future. Invalid
  returns 422 `Invalid expiry`; past returns 422 `Expiry must be in the future`.

Flow: call RPC `ban_user`; database errors return 422 with mapped message (for example `You cannot
ban yourself`, `The owner account cannot be banned`, `Account not found`, `Owner access
required`). Audit `user.banned` with `{ reason, expires_at }`.

Response: `{ "data": { "user_id": "...", "banned": true } }`.

### `POST /users/:id/unban`

Auth: Owner. Rate limit 30 per minute. Calls RPC `unban_user`. Audit `user.unbanned`.

Response: `{ "data": { "user_id": "...", "banned": false } }`.

### `PATCH /users/:id/role`

Auth: Owner.

Body: `{ "role": "owner" | "admin" | "user" }`.

Validation:

- Invalid UUID returns 422 `Invalid id`.
- Invalid role returns 422 `role must be owner, admin or user`.
- Demoting self returns 422 `The owner cannot demote their own account`.
- Demoting a target currently `owner` when there is at most one owner returns 422
  `Cannot demote the last owner account`.

Flow: update `profiles.role` as the Owner; database trigger applies. Audit `user.role.changed` with
`{ role }`. Insert notification for the target with type `role.updated`, title `Your role was
updated`, body `You are now an <role>.`, subject type `profile`, subject ID target ID.

Response: `{ "data": { ...updatedProfile } }`.

### `POST /users/invite`

Auth: Owner. Rate limit 20 per minute.

Body: `{ "email": "name@example.com", "full_name": "Optional", "role": "admin" | "owner" }`.

Validation:

- Valid email shape required: 422 `A valid email is required`.
- Eligibility is checked by the database trigger against the private allowlist; ineligible
  addresses return 422 `This email address cannot be invited.`
- Role must be `admin` or `owner`: 422 `role must be admin or owner`.
- Full name trimmed and capped at 120 characters.

Flow:

1. Delete expired unaccepted invites for the same email.
2. Generate a 32-byte hex token and store only its SHA-256 hash.
3. Expiry: 2 days for owner, 7 days for admin.
4. Insert the invite.
5. Duplicate pending email returns 409 `This email already has a pending invite` (unique violation
   `23505`).
6. Audit `user.invited` with `{ role }`.
7. Build `acceptPath = /#accept-invite=<token>` and `acceptUrl = <first ADMIN_ORIGIN>/...`.

Response 201:

```json
{
  "data": {
    "id": "uuid",
    "email": "name@example.com",
    "full_name": "Name",
    "role": "admin",
    "expires_at": "2026-12-24T10:00:00.000Z",
    "accepted_at": null,
    "created_at": "2026-12-17T10:00:00.000Z"
  },
  "acceptPath": "/#accept-invite=<64 hex chars>",
  "acceptUrl": "https://rbu-nagpur-admin.vercel.app/#accept-invite=<64 hex chars>"
}
```

### `GET /users/invites`

Auth: Owner. Returns up to 100 invites ordered by `created_at` descending with columns
`id, email, full_name, role, expires_at, accepted_at, accepted_by, created_at`.

### `DELETE /users/invites/:id`

Auth: Owner. Revokes an unaccepted invite.

- Missing invite returns 404 `Invite not found`.
- Accepted invite returns 409 `Invite was already accepted`.
- Audit `user.invite.revoked`.
- Response: `{ "ok": true }`.

### `POST /auth/accept-invite`

Auth: Any allowed, unbanned signed-in user. Rate limit 10 per minute.

Body: `{ "token": "<64 hex characters>" }`.

- Token format must match `/^[a-fA-F0-9]{64}$/`, otherwise 422 `Invalid invite token`.
- Hash the token with SHA-256 and call RPC `accept_invite`.
- Database errors return 422 with the database message, typically `Invalid or expired invite`.
- Audit `user.invite.accepted` with `{ role }`.
- Notify all Owners except the actor: type `user.joined`, title `New admin joined`, body
  `<actor email> accepted an invite and is now <role>.`
- Fetch and return the updated profile.

Response: `{ "data": { ...profile }, "invite": { ...claimedInviteRow } }`.

## Notification routes

All notification routes require Auth and operate only on the caller's own rows.

### `GET /notifications`

Returns up to 100 notifications ordered by `created_at` descending. Query `?unread=1` limits to
unread rows.

Response: `{ "data": [ ...notifications ] }`.

### `GET /notifications/unread-count`

Returns `{ "count": <number> }` using an exact count of unread rows.

### `POST /notifications/:id/read`

Marks one notification read where `id = id` and `user_id = caller`. Missing or not owned returns
404 `Notification not found`.

Response: `{ "data": { ...updatedNotification } }`.

### `POST /notifications/read-all`

Marks all unread notifications for the caller as read.

Response: `{ "ok": true }`.

## Device routes

Used by the Android app for FCM push registration.

### `POST /devices`

Auth: Any.

Body: `{ "token": "<FCM registration token>", "platform": "android" | "ios" }`.

- Token trimmed, required, max 4,096 characters; otherwise 422 `token is required`.
- Platform defaults to `android` unless exactly `ios`.
- Upserts on `token` conflict with `{ user_id: caller, token, platform, updated_at: now }`.
- Response 201: `{ "ok": true }`.

### `DELETE /devices`

Auth: Any.

Body: `{ "token": "<token>" }`. Deletes the token only where `user_id = caller` and `token =
token`. Missing token returns 422 `token is required`.

Response: `{ "ok": true }`.

## Audit route

### `GET /audit-logs`

Auth: Owner. Returns audit rows ordered by `created_at` descending.

Query: `limit` optional, parsed as integer, clamped between 1 and 500, default 100.

Response: `{ "data": [ ...auditRows ] }`.

## Audit actions written by the API

| Action | Trigger |
|---|---|
| `profile.updated` | `PATCH /me` |
| `event.created`, `post.created`, `team_member.created` | Content create without submit |
| `event.submitted`, `post.submitted`, `team_member.submitted` | Content create with submit or explicit submit |
| `event.updated`, `post.updated`, `team_member.updated` | Content update |
| `event.deleted`, `post.deleted`, `team_member.deleted` | Content delete |
| `junior.registered` | `POST /juniors` |
| `junior.updated` | `PATCH /juniors/:id` |
| `junior.deleted` | `DELETE /juniors/:id` |
| `junior.resubmitted` | `POST /juniors/:id/submit` |
| `approval.decided` | `POST /approvals/:id/decide` |
| `user.role.changed` | `PATCH /users/:id/role` |
| `user.invited` | `POST /users/invite` |
| `user.invite.revoked` | `DELETE /users/invites/:id` |
| `user.invite.accepted` | `POST /auth/accept-invite` |
| `user.banned` | `POST /users/:id/ban` |
| `user.unbanned` | `POST /users/:id/unban` |

Audit inserts are best-effort: a failed insert is logged and never fails the main request.

## Notifications created by the API

| Type | Recipient | When |
|---|---|---|
| `approval.requested` | All Owners except the actor | Content submitted or candidate registered/resubmitted |
| `approval.decided` | The submitter, unless the Owner decided their own submission | Decision made |
| `role.updated` | The target account | Role changed |
| `user.joined` | All Owners except the actor | Invite accepted |

Each insert is followed by a best-effort FCM fan-out through `sendPushToUsers`. Push failure never
affects the API response.

## Example requests

### Submit an event in one call

```powershell
$token = "<supabase access token>"
$body = @{
  title = "Robotics Open Lab"
  description = "Hands-on session for first and second year students."
  venue = "RBU Innovation Lab"
  starts_at = "2027-01-15T10:00:00.000Z"
  ends_at = "2027-01-15T13:00:00.000Z"
  submit = $true
} | ConvertTo-Json

Invoke-RestMethod `
  -Method Post `
  -Uri "https://rbu-nagpur-api.vercel.app/events" `
  -Headers @{ Authorization = "Bearer $token" } `
  -ContentType "application/json" `
  -Body $body
```

### Owner approves

```powershell
Invoke-RestMethod `
  -Method Post `
  -Uri "https://rbu-nagpur-api.vercel.app/approvals/<approvalId>/decide" `
  -Headers @{ Authorization = "Bearer $token" } `
  -ContentType "application/json" `
  -Body (@{ decision = "approved"; comment = "Looks good" } | ConvertTo-Json)
```

### Withdraw a pending event

```powershell
Invoke-RestMethod `
  -Method Patch `
  -Uri "https://rbu-nagpur-api.vercel.app/events/<eventId>" `
  -Headers @{ Authorization = "Bearer $token" } `
  -ContentType "application/json" `
  -Body (@{ status = "draft" } | ConvertTo-Json)
```

### Public feed

```powershell
Invoke-RestMethod "https://rbu-nagpur-api.vercel.app/public/events"
```

## Known behaviors worth remembering

- One-request create plus submit is atomic in intent but not a database transaction. If the
  approval insert fails, the code compensates by reverting the row to draft and returns 400.
- `POST /juniors` inserts the candidate first. If the approval insert fails, the candidate row
  stays in `pending` with no approval. This is rare and can be fixed by deleting or resubmitting.
- Approval decisions claim the approval row atomically. A second concurrent decision returns 409.
- Deleting content does not delete approval history or notifications that reference it.
- Posts have full API support but no admin UI form yet.
- The public website does not call `/public/*`; it uses the Supabase REST API directly with the
  publishable key. The `/public/*` routes exist for API consumers and health checks.
