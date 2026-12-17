import { registerPlugin } from "@capacitor/core";

export interface AppUpdaterPlugin {
  canInstall(): Promise<{ granted: boolean }>;
  downloadAndInstall(options: {
    url: string;
    version: string;
  }): Promise<{ status: "permission_required" | "installer_opened" }>;
  addListener(
    eventName: "downloadProgress",
    listenerFunc: (event: { percent: number }) => void,
  ): Promise<{ remove: () => Promise<void> }>;
}

export const AppUpdater = registerPlugin<AppUpdaterPlugin>("AppUpdater");
