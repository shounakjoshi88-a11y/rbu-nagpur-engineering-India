import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "in.rbu.eiadmin",
  appName: "EI Admin",
  webDir: "dist",
  server: {
    androidScheme: "https",
  },
};

export default config;
