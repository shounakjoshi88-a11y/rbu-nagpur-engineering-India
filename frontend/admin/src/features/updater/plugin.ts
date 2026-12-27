import { registerPlugin } from "@capacitor/core";

export type InstallResultEvent = {
  status:
    | "confirm_required"
    | "success"
    | "cancelled"
    | "saved_to_downloads"
    | "failed";
  path?: string;
  message?: string;
};

export interface AppUpdaterPlugin {
  canInstall(): Promise<{ granted: boolean }>;
  getInstallInfo(): Promise<{ vivo: boolean; channel: "stable" | "vivo" }>;
  openDownloads(): Promise<void>;
  downloadAndInstall(options: {
    url: string;
    version: string;
  }): Promise<{
    status: "permission_required" | "installer_opened" | "saved_to_downloads";
    path?: string;
    strategy?: string;
  }>;
  addListener(
    eventName: "downloadProgress",
    listenerFunc: (event: { percent: number }) => void,
  ): Promise<{ remove: () => Promise<void> }>;
  addListener(
    eventName: "installResult",
    listenerFunc: (event: InstallResultEvent) => void,
  ): Promise<{ remove: () => Promise<void> }>;
}

export const AppUpdater = registerPlugin<AppUpdaterPlugin>("AppUpdater");
