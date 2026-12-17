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

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(appVersion()),
  },
  build: {
    // Older Android WebViews (Android 8/9 era) need older JS output.
    target: "es2017",
  },
});
