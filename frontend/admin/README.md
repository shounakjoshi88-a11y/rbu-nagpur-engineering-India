# Admin (mobile-first PWA and Android WebView)

EI Admin is the installable admin app used from a phone or desktop browser. Admins submit events,
team profiles and candidates; submissions go to the Owner for approval. Owner-only screens handle
approvals, invites, roles, bans and the audit log.

- Web/PWA: `https://rbu-nagpur-admin.vercel.app`
- Android app: `in.rbu.eiadmin`, version 1.5 (versionCode 6), Capacitor 9 wrapper in `android/`
- Sign-in: Google only through Supabase Auth (PKCE), strict `@rbunagpur.in` accounts

## Commands

```powershell
npm ci
$env:VITE_API_URL = "http://127.0.0.1:3100"
npm run dev -- --port 5174 --host 127.0.0.1
npm run build                 # tsc --noEmit && vite build
```

Set `VITE_API_URL = "https://rbu-nagpur-api.vercel.app"` before any production or Android build.

Android build, OAuth deep link, notifications and release signing:
[../../docs/android-app.md](../../docs/android-app.md).

App screens, image pipeline, Paper Dash boot and notifications:
[../../docs/admin-app.md](../../docs/admin-app.md).
