import type { AppUpdate, UpdaterStatus } from "../../types";

export const updaterState = {
  currentAppVersion: typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "",
  currentVersionResolved: false,
  latestUpdate: null as AppUpdate | null,
  status: "idle" as UpdaterStatus,
  percent: 0,
  error: "",
  savedPath: "",
  dismissedTag: null as string | null,
  lastMessage: "",
  checkedOnce: false,
  pillEl: null as HTMLElement | null,
  listenersBound: false,
  timer: undefined as number | undefined,
  checkPromise: null as Promise<{ ok: boolean; message: string }> | null,
  pendingInstallPermission: false,
};
