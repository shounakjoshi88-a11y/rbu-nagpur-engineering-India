# Modules

Each file or folder registers one route slice and exports a register function that `src/app.ts`
calls. Shared business logic lives in `../services`.

- Single-file slices: `public.ts`, `juniors.ts`, `audit.ts`, `notifications.ts`, `devices.ts`.
- `content/`: generic routes for events, posts and team members. `types.ts`, `validation.ts`,
  `create.ts`, `read.ts`, `update.ts`, `remove.ts`, `submit.ts`, `register.ts` and `presets.ts`
  (submission field presets), re-exported by `index.ts`.
- `approvals/`: owner queue and decisions. `shared.ts`, `list.ts`, `decide.ts` and `index.ts`.
- `users/`: signed-in profile (`profile.ts`), account admin (`admin.ts`: roles, bans, list) and
  invite management (`invites.ts`), re-exported by `index.ts`.
- `auth/`: invite acceptance (`accept-invite.ts`) and `index.ts`.
- `events/.gitkeep`: placeholder folder kept for future event-specific routes.
