# Admin (mobile-first PWA and Android WebView)

EI Admin is the installable admin app used from a phone or desktop browser. Admins submit events,
team profiles and candidates; submissions go to the Owner for approval. Owner-only screens handle
approvals, invites, roles, bans and the audit log.

- Web/PWA: `https://rbu-nagpur-admin.vercel.app`
- Android app: `in.rbu.eiadmin`, version 1.9 (versionCode 10), Capacitor 9 wrapper in `android/`
- Android releases: GitHub Releases tagged `android-v<version>` with the signed APK attached
- In-app updates: version pill, local notification, Account version card and native APK installer
- Sign-in: Google only through Supabase Auth. Web prefers Google Identity Services ID tokens with a PKCE fallback; Android uses Custom Tabs and PKCE. Eligibility is enforced by the private database allowlist.

## Commands

```powershell
npm ci
$env:VITE_API_URL = "http://127.0.0.1:3100"
npm run dev -- --port 5174 --host 127.0.0.1
npm run build                 # tsc --noEmit && vite build
```

Set `VITE_API_URL = "https://rbu-nagpur-api.vercel.app"` before any production or Android build.

Android build, OAuth deep link, notifications, in-app updates and release signing:
[../../docs/android-app.md](../../docs/android-app.md).

App screens, image pipeline, Paper Dash boot, notifications and update UI:
[../../docs/admin-app.md](../../docs/admin-app.md).

Publish a release from the repository root after bumping the version and pushing:

```powershell
pwsh -File scripts\release-android.ps1 -Notes "What changed in this release."
```
