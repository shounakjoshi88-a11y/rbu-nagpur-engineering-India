# Admin source

EI Admin is intentionally compact. Most of the app lives in `main.ts`; the loading animation and
image pipeline are separate modules.

- `main.ts` - Supabase client with PKCE, Google sign-in for web and Android (Custom Tab plus
  `in.rbu.eiadmin://auth-callback` deep link), invite token handling, boot handoff, top bar, and
  render functions for Submit, My submissions, Notifications, Account, Approvals, Accounts and
  Audit. Also owns in-app heads-up notifications, 25 second unread polling, Android local
  notifications and FCM token registration.
- `boot.ts` - Paper Dash loading screen on canvas: paper boat, waves, lighthouse island, the five
  humorous status lines, adaptive quality between 0.45 and 0.86, DPR cap 2.5, readiness-driven
  progress and `paperdash:done` handoff event. Debug stats at `window.__EI_BOOT_STATS__`.
- `images.ts` - EXIF-aware decode, optional square crop for team photos, stepped downscale,
  adaptive WebP budgets (events 1600 px / 480 px thumb; team 800 px / 240 px thumb), parallel
  upload with one retry to `content-images`.
- `admin.css` - styles for boot, login, header, tabs, cards, forms, tables, notifications and the
  heads-up banner.

UI icons come from `/icons.svg` (Lucide sprite, copied from `public/`) and the round brand mark
from `/mark-round.svg`. Static assets, manifest and fonts live in `../public/`.
