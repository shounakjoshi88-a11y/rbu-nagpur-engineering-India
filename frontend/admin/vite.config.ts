import { defineConfig } from "vite";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

// The Android versionName in build.gradle is the single source of truth for
// the app version shown in the UI and compared with the latest GitHub release.
function appVersion(): string {
  try {
    const gradlePath = fileURLToPath(new URL("./android/app/build.gradle", import.meta.url));
    const gradle = readFileSync(gradlePath, "utf8");
    const match = gradle.match(/versionName\s+"([^"]+)"/);
    if (match) return match[1];
  } catch {
    /* fall back to a placeholder so web builds never fail on a missing file */
  }
  return "0.0.0";
}

const APP_CSP =
  "default-src 'self'; script-src 'self' https://accounts.google.com/gsi/client; script-src-attr 'none'; style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style; img-src 'self' data: blob: https://oyqaczokmcryycxbwjia.supabase.co https://*.googleusercontent.com; connect-src 'self' https://oyqaczokmcryycxbwjia.supabase.co https://rbu-nagpur-api.vercel.app https://api.github.com https://accounts.google.com/gsi/; frame-src https://accounts.google.com/gsi/; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'; worker-src 'none'";

// Android WebViews load the built index.html from the APK, where HTTP response
// headers (vercel.json) do not apply. Inject the same policy as a meta tag in
// production builds only so Vite dev HMR websockets keep working.
function cspMetaPlugin() {
  return {
    name: "ei-csp-meta",
    apply: "build" as const,
    transformIndexHtml(html: string) {
      return {
        html,
        tags: [
          {
            tag: "meta",
            attrs: { "http-equiv": "Content-Security-Policy", content: APP_CSP },
            injectTo: "head-prepend" as const,
          },
        ],
      };
    },
  };
}

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(appVersion()),
  },
  plugins: [cspMetaPlugin()],
  build: {
    // Older Android WebViews (Android 8/9 era) need older JS output.
    target: "es2017",
  },
});
