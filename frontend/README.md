# Frontend

Vite applications and shared scaffolding. Each app has its own `package.json`, lockfile and
independent build; install and run commands inside the app folder.

- `web/` - public website. Multi-page static Vite build served from Vercel. Plain HTML pages, a
  build-time shell plugin, shared CSS, small classic scripts and two ES modules (`motion.js`,
  `wind.js`). Reads published content live from Supabase with the publishable key and keeps a
  static fallback. See [web/README.md](web/README.md) and
  [../docs/website.md](../docs/website.md).
- `admin/` - EI Admin, a mobile-first Vite + TypeScript PWA used by admins and the Owner to
  submit and approve content, manage accounts and read notifications. Also wrapped as the
  Android app in `admin/android/`. See [admin/README.md](admin/README.md) and
  [../docs/admin-app.md](../docs/admin-app.md).
- `shared/` - reserved folder for future cross-app types. It is not imported by either app yet,
  so changes there do not affect the builds. See [shared/README.md](shared/README.md).

## Ports and APIs

| App | Dev URL | Talks to |
|---|---|---|
| `web` | `http://localhost:5173` | Supabase project `oyqaczokmcryycxbwjia` directly |
| `admin` | `http://127.0.0.1:5174` or `http://localhost:5174` | Supabase Auth/Storage and the Fastify API (`VITE_API_URL`, default `http://127.0.0.1:3100`) |

Admin and Owner sign-in uses Google OAuth through Supabase Auth with PKCE. There is no password
login. Eligibility is enforced only by the private database allowlist; the client mirrors no
address rule, and the API and PostgreSQL RLS reject ineligible accounts with a generic message.

Detailed local setup and troubleshooting: [../docs/local-development.md](../docs/local-development.md).
