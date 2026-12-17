# Admin source

EI Admin is a small TypeScript single-page app split by responsibility. `main.ts` only boots the
app through `init.ts`; the screens, features and shared helpers live in their own modules.

- `main.ts` and `init.ts` - entry point and startup: invite token capture, auth callback cleanup,
  initial session check, first render and boot progress handoff.
- `config.ts` - environment values, allowed domain, invite key and Android release constants.
- `state.ts` - shared mutable session, profile, tab, flash and invite state.
- `router.ts` - renderer registry. The shell registers the page renderers, which keeps page modules
  from importing the shell and creating a cycle.
- `types/index.ts` - shared profile, notification, approval, invite, audit and update types.
- `lib/` - API client, DOM and formatting helpers, platform check and Supabase client.
- `components/layout/` - app shell (`shell.ts`) and top bar (`topbar.ts`).
- `components/ui/` - avatar rendering and icon markup.
- `features/auth/` - Google OAuth for web and Android, strict `@rbunagpur.in` guard, deep-link
  callback handling and auth event handling.
- `features/boot/` - Paper Dash loading screen: `index.ts` scene loop, `draw.ts` waves and sprite
  drawing, `quality.ts` FPS stats and adaptive resolution, `painter.ts` paper-cut background painter,
  `progress.ts` readiness handoff, plus `constants.ts` and `types.ts`.
- `features/images/` - image decode, crop, resize, WebP compression, upload and field wiring:
  `process.ts` pipeline entry, `budgets.ts` size and quality targets, `canvas.ts` decode and scaling,
  `encode.ts` WebP/JPEG ladder and shrink pass, plus `upload.ts`, `field.ts`, `types.ts` and
  `index.ts`.
- `features/notifications/` - heads-up banner, unread badge polling, local notifications and FCM
  registration.
- `features/updater/` - GitHub release check, update pill, Account update card and native installer
  handoff: `index.ts` polling and install flow, `release.ts` release fetch, version compare and
  cache, `state.ts` shared state, `ui.ts` pill and Account card, and `plugin.ts` Capacitor bridge.
- `pages/` - one render module per tab and auth screen.
- `styles/` - ordered stylesheet modules imported by `admin.css`.

UI icons come from `/icons.svg` (Lucide sprite, copied from `public/`) and the round brand mark
from `/mark-round.svg`. Static assets, manifest and fonts live in `../public/`.
