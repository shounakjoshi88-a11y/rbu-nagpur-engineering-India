import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "in.rbu.eiadmin",
  appName: "EI Admin",
  webDir: "dist",
  server: {
    androidScheme: "http",
    // Production uses HTTPS. Loopback hosts stay allowed in
    // network_security_config.xml for local USB/emulator development only.
    cleartext: false,
  },
};

export default config;
