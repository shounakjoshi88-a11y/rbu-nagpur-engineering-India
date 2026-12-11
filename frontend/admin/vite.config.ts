import { defineConfig } from "vite";

export default defineConfig({
  build: {
    // Older Android WebViews (Android 8/9 era) need older JS output.
    target: "es2017",
  },
});
