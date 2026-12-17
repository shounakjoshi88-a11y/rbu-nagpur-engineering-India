# Database

The chapter uses Supabase project `oyqaczokmcryycxbwjia` in region `ap-south-1` on the Free plan.
PostgreSQL holds all content, accounts metadata, approvals, notifications, invites, bans, device
tokens and audit records. Row Level Security, triggers and security-definer RPCs enforce the rules
inside the database itself.

The files in `supabase/migrations/` are the source of truth. The live database has migrations 1
through 9 applied.

## Migrations

| # | File | What it adds or changes |
|---|---|---|
| 1 | `20261211040000_create_core_schema.sql` | Extensions, enums, core tables (`profiles`, `events`, `posts`, `juniors`, `approvals`, `audit_logs`), indexes, `set_updated_at`, `handle_new_user`, `current_user_role`, `guard_role_change`, initial RLS and select-only anon grants |
| 2 | `20261211043000_add_team_members_and_write_policies.sql` | `team_members` table and indexes; staff write and update policies, owner delete policies, profile update policy and staff audit insert |
| 3 | `20261211050000_add_notifications_and_invites.sql` | `notifications` and `invites` tables; owner-only invite policies; first `accept_invite` function |
| 4 | `20261211060000_add_image_pipeline.sql` | Thumbnail columns on events, posts and team members; public-read `content-images` storage bucket and first storage policies |
| 5 | `20261211070000_security_hardening.sql` | `guard_status_change` trigger; notification insert restriction; bucket 5 MB limit and MIME allowlist; own-folder storage policies; function execute revokes |
| 6 | `20261211080000_deep_audit_fixes.sql` | Transaction-local invite grant; atomic invite claim; profile email/id guard; stricter status guards; audit actor email forcing; tightened select and insert policies; notification type allowlist; image URL shape checks; least-privilege grants; `cancel_pending_approval` |
| 7 | `20261216090000_add_device_tokens.sql` | `device_tokens` table and policies for FCM push |
| 8 | `20261217090000_auth_domain_guard.sql` | `is_allowed_email`, `bans`, old `owner_emails`, auth email trigger, `is_allowed_user`, `is_owner`, gated `current_user_role`, `api_identity`, `ban_user`, `unban_user`, `list_bans`, invite email check, eligibility check in `accept_invite`, restrictive `allowed users only` policies on all ten app tables and `storage.objects`, owner seed |
| 9 | `20261218090000_security_audit_fixes.sql` | Revoke Supabase default `anon` grants on `device_tokens`; strip `TRUNCATE`, `REFERENCES`, `TRIGGER` from `anon` and `authenticated` across `public`; revoke future-object defaults for `postgres`; scope `juniors_update_staff` to owner or row creator; limit `audit_insert_own` to staff actors; limit `notifications_insert` recipients (self, owner, or admin-to-owner); revoke `is_allowed_email` execute from clients |
| 10 | `20261218100000_private_allowlist.sql` | Private schema `private.auth_config` and `private.owner_emails` (values seeded out of band); `is_allowed_email` reads private config; generic auth and invite errors; `invites_validate_email` trigger replaces CHECK; last-owner-safe `guard_role_change`; `sync_profile_email` trigger; atomic `submit_subject`, `decide_approval`, `register_junior`, `register_device_token`; pending-approval cleanup trigger; drops `public.owner_emails` and `cancel_pending_approval`; anon `team_members` column grants |
| 11 | `20261218110000_device_token_guard.sql` | `register_device_token` rejects a token linked to another account instead of reassigning it |

Migrations are applied in filename order. Migrations 8 to 11 use explicit transactions.

## Enums

| Enum | Values |
|---|---|
| `user_role` | `owner`, `admin`, `user` |
| `content_status` | `draft`, `pending`, `approved`, `rejected`, `published` |
| `approval_decision` | `pending`, `approved`, `rejected` |

`content_status` is shared by events, posts, team members and juniors. For public content the
meaningful states are `draft`, `pending`, `rejected` and `published`. For juniors the Owner
approves to `approved`. `approved` is also allowed on public content by the enum and trigger for
compatibility, though the API publishes approved content to `published`.

## Tables

### `profiles`

One row per `auth.users` account allowed into the system.

| Column | Type | Notes |
|---|---|---|
| `id` | `uuid` | Primary key, references `auth.users(id)` on delete cascade |
| `email` | `text` | Not null, normalised lowercase email kept in sync with `auth.users` |
| `full_name` | `text` | Display name, set from Google metadata or local part, editable by the user through `/me` |
| `role` | `user_role` | Not null, default `user` |
| `created_at` | `timestamptz` | Default `now()` |
| `updated_at` | `timestamptz` | Default `now()`, maintained by `set_updated_at` |

### `events`

| Column | Type | Notes |
|---|---|---|
| `id` | `uuid` | Primary key, `gen_random_uuid()` |
| `title` | `text` | Not null |
| `slug` | `text` | Not null, unique |
| `description` | `text` | Optional, API cap 20,000 characters |
| `venue` | `text` | Optional |
| `starts_at` | `timestamptz` | Required by API; drives upcoming versus past classification |
| `ends_at` | `timestamptz` | Optional, must be at or after `starts_at` |
| `image_url` | `text` | Optional, shape checked |
| `image_thumb_url` | `text` | Optional, shape checked |
| `status` | `content_status` | Not null, default `draft` |
| `created_by` | `uuid` | References `profiles(id)` on delete set null |
| `published_at` | `timestamptz` | Set by API when status becomes `published` |
| `created_at`, `updated_at` | `timestamptz` | Default `now()` |

Index: `events_status_starts_idx (status, starts_at)`.

### `posts`

| Column | Type | Notes |
|---|---|---|
| `id` | `uuid` | Primary key |
| `title` | `text` | Not null |
| `slug` | `text` | Not null, unique |
| `excerpt` | `text` | Optional |
| `body` | `text` | Optional, API cap 20,000 characters |
| `image_url`, `image_thumb_url` | `text` | Optional, shape checked |
| `status` | `content_status` | Default `draft` |
| `created_by` | `uuid` | References `profiles(id)` on delete set null |
| `published_at`, `created_at`, `updated_at` | `timestamptz` | Standard |

Index: `posts_status_published_idx (status, published_at)`.

Posts exist in the API and database and are exposed publicly at `/public/posts`. The admin app
does not currently have a Posts form; only events, team profiles and candidates are submitted from
the UI.

### `team_members`

| Column | Type | Notes |
|---|---|---|
| `id` | `uuid` | Primary key |
| `name` | `text` | Not null |
| `role_title` | `text` | Not null |
| `year` | `text` | Optional |
| `branch` | `text` | Optional |
| `photo_url`, `photo_thumb_url` | `text` | Optional, shape checked |
| `email` | `text` | Optional |
| `linkedin_url`, `instagram_url` | `text` | Optional |
| `sort_order` | `int` | Not null, default 0; API accepts integer 0 to 100000 |
| `status` | `content_status` | Default `draft` |
| `created_by` | `uuid` | References `profiles(id)` on delete set null |
| `published_at`, `created_at`, `updated_at` | `timestamptz` | Standard |

Index: `team_members_status_sort_idx (status, sort_order)`.

### `juniors`

Candidate registrations. This table contains personal data.

| Column | Type | Notes |
|---|---|---|
| `id` | `uuid` | Primary key |
| `full_name` | `text` | Not null |
| `email` | `text` | Not null |
| `phone` | `text` | Optional |
| `college` | `text` | Optional |
| `year` | `text` | Optional |
| `branch` | `text` | Optional |
| `interests` | `text` | Optional |
| `status` | `content_status` | Not null, default `pending` |
| `created_by` | `uuid` | References `profiles(id)` on delete set null |
| `reviewed_by` | `uuid` | References `profiles(id)` on delete set null, set when Owner approves |
| `created_at`, `updated_at` | `timestamptz` | Standard |

Index: `juniors_status_idx (status)`.

### `approvals`

Pending and historical decisions on events, posts, team members and juniors.

| Column | Type | Notes |
|---|---|---|
| `id` | `uuid` | Primary key |
| `subject_type` | `text` | Not null, check in `event`, `post`, `team_member`, `junior` |
| `subject_id` | `uuid` | Not null, ID in the corresponding table |
| `submitted_by` | `uuid` | References `profiles(id)` on delete set null |
| `reviewer_id` | `uuid` | References `profiles(id)` on delete set null |
| `decision` | `approval_decision` | Not null, default `pending` |
| `comment` | `text` | Optional, API truncates to 1,000 characters |
| `created_at` | `timestamptz` | Default `now()` |
| `decided_at` | `timestamptz` | Set on decision |

Indexes:

- `approvals_subject_idx (subject_type, subject_id)`
- `approvals_pending_unique` unique partial index on `(subject_type, subject_id) where decision = 'pending'`, preventing duplicate open approvals for one subject.

### `audit_logs`

| Column | Type | Notes |
|---|---|---|
| `id` | `uuid` | Primary key |
| `actor_id` | `uuid` | References `profiles(id)` on delete set null |
| `actor_email` | `text` | Forced from `profiles` by trigger |
| `action` | `text` | Not null, e.g. `approval.decided`, `user.banned` |
| `subject_type` | `text` | Optional |
| `subject_id` | `uuid` | Optional |
| `metadata` | `jsonb` | Not null, default `{}` |
| `created_at` | `timestamptz` | Default `now()` |

Indexes: `audit_logs_created_idx (created_at desc)` and `audit_logs_actor_idx (actor_id, created_at desc)`.

### `notifications`

| Column | Type | Notes |
|---|---|---|
| `id` | `uuid` | Primary key |
| `user_id` | `uuid` | Not null, references `profiles(id)` on delete cascade |
| `type` | `text` | Not null, check one of `approval.requested`, `approval.decided`, `role.updated`, `user.joined` |
| `title` | `text` | Not null |
| `body` | `text` | Optional |
| `subject_type` | `text` | Optional |
| `subject_id` | `uuid` | Optional |
| `is_read` | `boolean` | Not null, default false |
| `created_at` | `timestamptz` | Default `now()` |

Index: `notifications_user_unread_idx (user_id, is_read, created_at desc)`.

### `invites`

| Column | Type | Notes |
|---|---|---|
| `id` | `uuid` | Primary key |
| `email` | `text` | Not null, normalised and validated by the `invites_validate_email` trigger |
| `full_name` | `text` | Optional |
| `role` | `user_role` | Not null, check only `admin` or `owner` |
| `token_hash` | `text` | Not null, unique SHA-256 hex hash of the invite token |
| `created_by` | `uuid` | References `profiles(id)` on delete set null |
| `expires_at` | `timestamptz` | Not null |
| `accepted_at` | `timestamptz` | Null until accepted |
| `accepted_by` | `uuid` | References `profiles(id)` on delete set null |
| `created_at` | `timestamptz` | Default `now()` |

Constraints, indexes and triggers:

- `invites_pending_email_unique` unique partial index on `lower(email) where accepted_at is null`.
- `invites_validate_email` `BEFORE INSERT OR UPDATE` trigger normalises `email` and calls
  `public.is_allowed_email(email)`, raising a generic error when ineligible. It replaced the old
  `invites_email_domain` CHECK in migration 10.

### `device_tokens`

One row per installed device and FCM token.

| Column | Type | Notes |
|---|---|---|
| `id` | `uuid` | Primary key |
| `user_id` | `uuid` | Not null, references `profiles(id)` on delete cascade |
| `token` | `text` | Not null, unique |
| `platform` | `text` | Not null, default `android`; API stores `android` or `ios` |
| `created_at` | `timestamptz` | Default `now()` |
| `updated_at` | `timestamptz` | Default `now()`, set by API on upsert |

Index: `device_tokens_user_id_idx (user_id)`.

Upserts go through the `register_device_token` RPC. A token can be refreshed by its current owner
only; an existing token linked to another account is rejected.

### `bans`

| Column | Type | Notes |
|---|---|---|
| `user_id` | `uuid` | Primary key, references `auth.users(id)` on delete cascade |
| `reason` | `text` | Not null, check length 1 to 1000 |
| `banned_by` | `uuid` | References `auth.users(id)` on delete set null |
| `active` | `boolean` | Not null, default true |
| `expires_at` | `timestamptz` | Optional |
| `created_at`, `updated_at` | `timestamptz` | Default `now()` |

RLS is enabled and all privileges are revoked from `anon` and `authenticated`. Access is only
through `ban_user`, `unban_user` and `list_bans`.

### `private.auth_config` and `private.owner_emails`

Migration 10 created the `private` schema and dropped the old `public.owner_emails` table. The
private schema is not exposed through the Supabase API and all privileges are revoked from
`public`, `anon`, `authenticated` and `service_role`.

| Table | Columns | Purpose |
|---|---|---|
| `private.auth_config` | `id`, `email_domain`, `local_suffix`, `updated_at` | Single-row allowlist configuration read by `is_allowed_email` |
| `private.owner_emails` | `email`, `created_at` | Addresses that bootstrap the Owner role on first sign-in |

Both tables are seeded out of band on the live project. Their values are never committed to the
repository or written into docs, client bundles or error messages. RLS is enabled and only
security-definer functions and migrations access them.

## Constraints that protect content

### Image URL shape checks

Added in migration 6 for `events.image_url`, `events.image_thumb_url`, `posts.image_url`,
`posts.image_thumb_url`, `team_members.photo_url` and `team_members.photo_thumb_url`. Each allows
only:

- `NULL`
- a URL starting with
  `https://oyqaczokmcryycxbwjia.supabase.co/storage/v1/object/public/content-images/`
- a legacy relative path starting with `/media/`

This blocks external hotlinking and arbitrary URLs in content rows.

### Notification type check

`notifications_type_check` allows only `approval.requested`, `approval.decided`, `role.updated`
and `user.joined`.

### Approval subject check

`approvals.subject_type` allows only `event`, `post`, `team_member` and `junior`.

## Triggers

| Trigger | Table | Timing | Function | Purpose |
|---|---|---|---|---|
| `on_auth_user_created` | `auth.users` | After insert | `handle_new_user` | Creates profile, assigns `owner` if email is in `private.owner_emails` |
| `on_auth_user_email_guard` | `auth.users` | Before insert or update | `guard_auth_user_email` | Rejects ineligible accounts and ineligible email changes with a generic message |
| `on_auth_user_email_sync` | `auth.users` | After update of email | `sync_profile_email` | Keeps `profiles.email` in sync |
| `invites_validate_email` | `invites` | Before insert or update of email | `validate_invite_email` | Normalises and validates invite email against private config |
| `events_clear_pending_approval`, `posts_clear_pending_approval`, `team_members_clear_pending_approval`, `juniors_clear_pending_approval` | content tables | After update of status | `clear_pending_approval_on_status_change` | Deletes pending approvals when a subject leaves pending |
| `profiles_set_updated_at` | `profiles` | Before update | `set_updated_at` | Updates `updated_at` |
| `events_set_updated_at` | `events` | Before update | `set_updated_at` | Updates `updated_at` |
| `posts_set_updated_at` | `posts` | Before update | `set_updated_at` | Updates `updated_at` |
| `juniors_set_updated_at` | `juniors` | Before update | `set_updated_at` | Updates `updated_at` |
| `team_members_set_updated_at` | `team_members` | Before update | `set_updated_at` | Updates `updated_at` |
| `profiles_guard_role` | `profiles` | Before update | `guard_role_change` | Blocks role changes by non-owners; allows transaction-local invite grant |
| `profiles_guard_email` | `profiles` | Before update | `guard_profile_email` | Blocks client changes to `email` and `id` when called with an auth session |
| `events_guard_status` | `events` | Before insert or update | `guard_status_change` | Content state machine and freeze rules |
| `posts_guard_status` | `posts` | Before insert or update | `guard_status_change` | Same |
| `team_members_guard_status` | `team_members` | Before insert or update | `guard_status_change` | Same |
| `juniors_guard_status` | `juniors` | Before insert or update | `guard_status_change` | Same |
| `audit_logs_force_actor_email` | `audit_logs` | Before insert | `audit_force_email` | Overwrites `actor_email` from `profiles` |

### `guard_status_change` rules

When `auth.uid()` is null (migrations, dashboard SQL, service role), the trigger lets the change
through. Otherwise:

1. If the caller is an Owner, all changes are allowed.
2. On insert, status must be `draft` or `pending`. Non-owners cannot create published, approved or
   rejected rows.
3. On update:
   - `created_by` cannot change.
   - Compare the row as JSON without `updated_at` and without `status` to detect content changes.
   - If the old row was `published` or `approved`, any change at all is rejected with
     `Published content can only be edited by the owner`.
   - If the old row was `pending` and content changed, the new status must be `draft`. This forces
     a pending item to be withdrawn to draft before editing.
   - Setting status to `published`, `approved` or `rejected` is owner-only.

The API mirrors these rules with clearer messages. Database triggers clear any pending approval
when a subject leaves the pending state, including a revert to draft.

### `guard_role_change` rules

If `new.role` differs from `old.role`:

- Demoting an owner takes an advisory transaction lock and is rejected when no other owner would
  remain, so concurrent requests cannot remove the last owner.
- If there is an authenticated caller and the caller is not an Owner, the change is allowed only
  when the transaction-local setting `app.invite_grant` equals `auth.uid()::text`. Only
  `accept_invite()` sets this setting, and only for the current transaction
  (`set_config(..., true)`).
- Otherwise the trigger raises `Only the owner can change roles`.

## Functions and RPCs

| Function | Security | Execute granted to | Purpose |
|---|---|---|---|
| `is_allowed_email(text)` | Definer, stable, empty search path | Revoked from clients | Reads `private.auth_config` and validates domain and local-part suffix |
| `is_allowed_user()` | Definer, stable, empty search path | `authenticated` | True when caller has an eligible auth email and no active unexpired ban |
| `is_owner()` | Definer, stable, empty search path | `authenticated` | True when caller role is `owner` and `is_allowed_user()` |
| `current_user_role()` | Definer, stable, empty search path | `authenticated` | Caller role gated by `is_allowed_user()` |
| `api_identity()` | Definer, stable, empty search path | `authenticated` | JSON identity for API middleware: id, email, role, allowed, banned, banned_reason |
| `handle_new_user()` | Definer, trigger | None (trigger only) | Profile provisioning and owner bootstrap from `private.owner_emails` |
| `guard_auth_user_email()` | Definer, trigger | None | Auth email eligibility guard with generic error |
| `sync_profile_email()` | Definer, trigger | None | Keeps `profiles.email` aligned with `auth.users.email` |
| `validate_invite_email()` | Definer, trigger | None | Normalises and validates invite email |
| `clear_pending_approval_on_status_change()` | Definer, trigger | None | Deletes pending approval when subject leaves pending |
| `guard_role_change()` | Definer, trigger | None | Role change guard and last-owner protection |
| `guard_profile_email()` | Definer, trigger | None | Profile email and id immutability |
| `guard_status_change()` | Definer, trigger | None | Content state machine |
| `audit_force_email()` | Definer, trigger | None | Forces audit actor email from profile |
| `ban_user(uuid, text, timestamptz)` | Definer | `authenticated` | Owner-only ban upsert with validation |
| `unban_user(uuid)` | Definer | `authenticated` | Owner-only deactivate ban |
| `list_bans()` | Definer, stable | `authenticated` | Owner-only list of active unexpired bans |
| `accept_invite(text)` | Definer | `authenticated` | Atomic invite claim plus role grant |
| `submit_subject(text, uuid)` | Definer | `authenticated` | Atomic submit: locks subject, sets pending, creates single approval |
| `decide_approval(uuid, text, text)` | Definer | `authenticated` | Atomic owner decision: locks approval and subject, updates both or neither |
| `register_junior(text, text, text, text, text, text, text)` | Definer | `authenticated` | Atomic candidate registration plus pending approval |
| `register_device_token(text, text)` | Definer | `authenticated` | Registers or refreshes the caller's device token, rejecting another owner's token |
| `set_updated_at()` | Invoker, trigger | None | Sets `updated_at = now()` |

All security-definer functions use `set search_path = ''` and schema-qualified names.

### `api_identity()` details

Returns one JSON object for `auth.uid()`:

```json
{
  "id": "uuid",
  "email": "user@example.com",
  "role": "admin",
  "allowed": true,
  "banned": false,
  "banned_reason": null
}
```

- `email` comes from `auth.users`, not from the JWT claim or `profiles`.
- `allowed` uses `is_allowed_email(u.email)`.
- `banned` is true when an active ban exists and is unexpired.
- `banned_reason` is the stored reason for an active unexpired ban, otherwise null.
- Returns no row if `auth.uid()` is null.

### `ban_user`, `unban_user`, `list_bans`

`ban_user`:

- Requires `is_owner()`.
- Reason trimmed length 1 to 1000.
- Target profile must exist.
- Caller cannot ban themselves.
- Target cannot have role `owner`.
- Expiry must be in the future if provided.
- Upserts `bans` with `active = true`.
- Returns `{"user_id": ..., "banned": true}`.

`unban_user`:

- Requires `is_owner()`.
- Sets `active = false` for the target.
- Returns `{"user_id": ..., "banned": false}`.

`list_bans`:

- Returns `user_id, reason, active, expires_at, created_at` only when `is_owner()` is true, only
  active rows, and only unexpired rows.

### `accept_invite()`

- Rejects callers where `is_allowed_user()` is false.
- Reads the caller's email from `auth.users`.
- Performs an atomic `UPDATE` claim matching `token_hash`, `accepted_at is null`,
  `expires_at > now()` and lowercase email equality.
- Raises `Invalid or expired invite` if nothing was claimed.
- Sets `app.invite_grant` to the caller ID for the current transaction.
- Updates `profiles.role` and optionally `full_name`.
- Returns the claimed invite row.

### `cancel_pending_approval()`

Deletes the row in `approvals` where subject type and ID match, `decision = 'pending'` and
`submitted_by = auth.uid()`. Used when a staff member withdraws their own pending submission back
to draft. It cannot cancel someone else's pending approval.

## Row Level Security

RLS is enabled on all ten app tables, plus `storage.objects`. Two kinds of policies combine:

- **Permissive** policies are OR-ed together. They grant the actual role-based access.
- **Restrictive** policies are AND-ed. The `allowed users only` restrictive policy requires
  `is_allowed_user()` for every command by `authenticated`.

Because `is_allowed_user()` checks the real auth email and active bans, a banned or outsider
account fails both the restrictive policy and every permissive policy that calls
`current_user_role()`.

### `profiles`

| Policy | Command | Roles | Expression |
|---|---|---|---|
| `profiles_select` | SELECT | authenticated | `id = auth.uid() or role = 'owner' or current_user_role() = 'owner'` |
| `profiles_update` | UPDATE | authenticated | Using and check: `id = auth.uid() or current_user_role() = 'owner'` |

A user can update only their own name (the API only accepts `full_name`). `guard_profile_email`
blocks email and id changes, and `guard_role_change` blocks role changes.

### `events`, `posts`, `team_members`

Each uses the same pattern, replacing `events` with the table name.

| Policy | Command | Roles | Expression |
|---|---|---|---|
| `<table>_select_published` | SELECT | anon, authenticated | `status = 'published'` |
| `<table>_select_staff` | SELECT | authenticated | `current_user_role() in ('owner', 'admin')` |
| `<table>_write_staff` | INSERT | authenticated | `current_user_role() in ('owner', 'admin') and created_by = auth.uid()` |
| `<table>_update_staff` | UPDATE | authenticated | Using and check: `current_user_role() in ('owner', 'admin')` |
| `<table>_delete_owner` | DELETE | authenticated | `current_user_role() = 'owner'` |

Additionally, each table has the restrictive `allowed users only` policy for all commands to
`authenticated`.

### `juniors`

| Policy | Command | Roles | Expression |
|---|---|---|---|
| `juniors_select_staff` | SELECT | authenticated | `current_user_role() = 'owner' or created_by = auth.uid()` |
| `juniors_write_staff` | INSERT | authenticated | `current_user_role() in ('owner', 'admin') and created_by = auth.uid()` |
| `juniors_update_staff` | UPDATE | authenticated | Using and check: `current_user_role() = 'owner' or created_by = auth.uid()` |
| `juniors_delete_owner` | DELETE | authenticated | `current_user_role() = 'owner'` |

The API scopes `GET /juniors` and `GET /juniors/:id` so non-owners only see their own
registrations, and only allows non-owners to edit `draft` or `rejected` candidates. The
`PATCH /juniors/:id` and `POST /juniors/:id/submit` routes also return 404 when a non-owner calls
them for a candidate they did not create. Migration 9 aligns the UPDATE policy with the same
owner-or-creator rule.

### `approvals`

| Policy | Command | Roles | Expression |
|---|---|---|---|
| `approvals_select` | SELECT | authenticated | `current_user_role() = 'owner' or submitted_by = auth.uid()` |
| `approvals_write_staff` | INSERT | authenticated | `current_user_role() in ('owner', 'admin') and submitted_by = auth.uid() and decision = 'pending' and reviewer_id is null` |
| `approvals_update_owner` | UPDATE | authenticated | Using and check: `current_user_role() = 'owner'` |

### `audit_logs`

| Policy | Command | Roles | Expression |
|---|---|---|---|
| `audit_select_owner` | SELECT | authenticated | `current_user_role() = 'owner'` |
| `audit_insert_own` | INSERT | authenticated | `actor_id = auth.uid() and current_user_role() in ('owner', 'admin')` |

The trigger `audit_force_email` overwrites `actor_email` from `profiles`, so a caller cannot forge
another actor's email. Migration 9 restricts inserts to active staff actors; regular users have
no audit write path.

### `notifications`

| Policy | Command | Roles | Expression |
|---|---|---|---|
| `notifications_select_own` | SELECT | authenticated | `user_id = auth.uid()` |
| `notifications_update_own` | UPDATE | authenticated | Using and check: `user_id = auth.uid()` |
| `notifications_insert` | INSERT | authenticated | `user_id = auth.uid() or current_user_role() = 'owner' or (current_user_role() = 'admin' and recipient profile role = 'owner')` |

Migration 9 narrows `notifications_insert` so regular users and admins cannot notify arbitrary
users: a user may notify themselves, an owner may notify any allowed user, and an admin may
notify owners or themselves (the API's approval and decision flows).

### `invites`

| Policy | Command | Roles | Expression |
|---|---|---|---|
| `invites_select_owner` | SELECT | authenticated | `current_user_role() = 'owner'` |
| `invites_insert_owner` | INSERT | authenticated | `current_user_role() = 'owner'` |
| `invites_update_owner` | UPDATE | authenticated | Using and check: `current_user_role() = 'owner'` |
| `invites_delete_owner` | DELETE | authenticated | `current_user_role() = 'owner'` |

### `device_tokens`

| Policy | Command | Roles | Expression |
|---|---|---|---|
| `device_tokens_own_select` | SELECT | authenticated | `auth.uid() = user_id` |
| `device_tokens_own_insert` | INSERT | authenticated | `auth.uid() = user_id` |
| `device_tokens_own_update` | UPDATE | authenticated | Using and check: `auth.uid() = user_id` |
| `device_tokens_own_delete` | DELETE | authenticated | `auth.uid() = user_id` |
| `device_tokens_staff_read` | SELECT | authenticated | Caller has a `profiles` row with role `owner` or `admin` |

The staff read policy lets the backend, running as the submitting staff user, look up owner and
staff tokens for FCM fan-out. The restrictive `allowed users only` policy still blocks banned and
outsider accounts.

### `bans` and private allowlist tables

RLS is enabled and there are no policies for `anon` or `authenticated`. All privileges are
revoked. Only database migrations and security-definer functions access them. The `private`
schema itself is not exposed through the Supabase API.

## Table grants

After migration 6 (`deep_audit_fixes.sql`) the table grants are least-privilege, and migration 9
closed the gaps left by objects created after that point:

- `anon` has no privileges on `device_tokens` (the default `ALL` grant was revoked) and only
  `SELECT` on `events`, `posts`, `team_members`.
- `anon` and `authenticated` have no `TRUNCATE`, `REFERENCES` or `TRIGGER` privileges on any
  `public` table. RLS does not cover `TRUNCATE`.
- Default privileges for `postgres` in `public` no longer grant anything on future tables,
  sequences or functions to `anon` or `authenticated`. The `supabase_admin` defaults are managed
  by Supabase and cannot be altered from the `postgres` role, so every new migration must still
  revoke unwanted grants explicitly.
- `is_allowed_email(text)` execute is revoked from `public`, `anon`, `authenticated` and
  `service_role`.
- `anon` has column-level `SELECT` on public team card columns only; contact columns are staff
  only under RLS.

| Role | Grants |
|---|---|
| `anon` | `SELECT` on `events`, `posts`, `team_members` only |
| `authenticated` | `SELECT` on `profiles`, `events`, `posts`, `team_members`, `juniors`, `approvals`, `audit_logs`, `notifications`, `invites`, `device_tokens`; `INSERT` on `events`, `posts`, `team_members`, `juniors`, `approvals`, `audit_logs`, `notifications`, `invites`, `device_tokens`; `UPDATE` on `profiles`, `events`, `posts`, `team_members`, `juniors`, `approvals`, `notifications`, `invites`, `device_tokens`; `DELETE` on `events`, `posts`, `team_members`, `juniors`, `invites`, `device_tokens` |

`device_tokens` was added in migration 7 with RLS policies and own/staff row access; migration 9
removed its stray `anon` grant and stripped `TRUNCATE`/`REFERENCES`/`TRIGGER` from
`authenticated`. `profiles`, `notifications` and `invites` have no delete grants for
`authenticated`, so profile deletion and notification deletion are not possible from clients.
`approvals` has no delete grant either; cancellation goes through `cancel_pending_approval()`.

Anon has no write privileges anywhere in `public`. Execute on helper functions is revoked from
`public` and `anon` and granted only where listed in the functions table.

## Storage

Bucket `content-images`:

| Setting | Value |
|---|---|
| Public | true |
| File size limit | 5,242,880 bytes (5 MB) |
| Allowed MIME types | `image/webp`, `image/jpeg`, `image/png` |

Object path convention from the admin app:
`<uid>/<events|team>/<timestamp>-<random>.<ext>` plus a `-thumb` variant.

### Storage policies on `storage.objects`

| Policy | Command | Roles | Expression |
|---|---|---|---|
| `content_images_public_read` | SELECT | anon, authenticated | `bucket_id = 'content-images'` |
| `content_images_insert_staff` | INSERT | authenticated | `bucket_id = 'content-images' and (storage.foldername(name))[1] = auth.uid()::text and exists (profiles where id = auth.uid() and role in ('admin','owner'))` |
| `content_images_update_staff` | UPDATE | authenticated | Same condition in using and check |
| `content_images_delete` | DELETE | authenticated | `bucket_id = 'content-images' and (caller role is owner or (first folder = uid and caller role in ('admin','owner')))` |
| `allowed users only` | ALL, restrictive | authenticated | `is_allowed_user()` in using and check |

What this means in practice:

- Anyone can read any image in the bucket, because content images are public once uploaded.
- Admins and Owners can upload and update only under their own `<uid>/` folder.
- Admins can delete only their own folder objects. Owners can delete any object in the bucket.
- Banned or ineligible users cannot read, write or delete through authenticated requests.
- The API's delete flow runs as the owner and removes objects referenced by a deleted content row
  on a best-effort basis.

### Image URL checks

The image URL CHECK constraints pin stored URLs to this project's public bucket path or legacy
`/media/` paths. If the Supabase project ref ever changes, those constraints and the CSP entries
in `vercel.json` must be updated together.

## Free-tier limits and operational notes

- Database size limit 500 MB, storage 1 GB, egress 5 GB per month on Free.
- The free project pauses after about one week without activity. Any query, including a
  lightweight keep-alive, resumes or keeps it active.
- Current content volume is tiny: a few dozen events, a team roster and candidate rows use well
  under a few megabytes of database space. Images are compressed before upload to roughly 45 to
  520 KB per main image, with smaller thumbnails.
- The API limits list endpoints: content 200 rows, approvals 200, juniors 200, notifications 100,
  invites 100, users 200, audit logs up to 500, public feeds 100 events, 100 posts and 200 team
  members.
- Device tokens are capped at 20 per FCM fan-out query.

## Common database tasks

### Check migration state

In the Supabase SQL editor:

```sql
select
  (select count(*) from public.events) as events,
  (select count(*) from public.posts) as posts,
  (select count(*) from public.team_members) as team_members,
  (select count(*) from public.profiles) as profiles,
  (select count(*) from public.bans where active) as active_bans;
```

### Inspect policies on a table

```sql
select policyname, permissive, cmd, roles, qual, with_check
from pg_policies
where schemaname = 'public' and tablename = 'events'
order by policyname;
```

### Check function grants

```sql
select p.proname, p.prosecdef, p.proconfig,
       has_function_privilege('anon', p.oid, 'execute') as anon_exec,
       has_function_privilege('authenticated', p.oid, 'execute') as auth_exec
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
order by p.proname;
```

### Verify that the restrictive policies exist

```sql
select tablename, policyname, permissive, cmd
from pg_policies
where policyname = 'allowed users only'
order by tablename;
```

Expected: one row for each of `profiles`, `events`, `posts`, `team_members`, `juniors`,
`approvals`, `audit_logs`, `notifications`, `invites`, `device_tokens` and `objects`.

### Promote an account manually

Prefer the Accounts tab. For break-glass recovery, see the SQL in
[authentication.md](authentication.md#owner-bootstrap-and-recovery).

### Recover from a bad migration

Because every migration is idempotent or guarded where practical, the safest recovery is:

1. Take a manual backup or note the current state.
2. Read the failing migration and check the Supabase SQL error.
3. Apply a new corrective migration instead of editing a migration that is already live.
4. Update this document and the migration table in README when the corrective migration lands.

Never edit an applied migration in place and expect the live database to follow. The live database
and the migration folder must stay in sync through new migration files.
