import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "in.rbu.eiadmin",
  appName: "EI Admin",
  webDir: "dist",
  server: {
    androidScheme: "http",
    // Allows the dev backend over http://127.0.0.1 (USB reverse / LAN).
    // Production should use an https API URL and can drop this flag.
    cleartext: true,
  },
};

export default config;
