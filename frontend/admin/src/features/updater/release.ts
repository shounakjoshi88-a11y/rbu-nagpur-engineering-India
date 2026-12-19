import { CapacitorHttp } from "@capacitor/core";
import {
  APP_RELEASE_PREFIX,
  APP_RELEASE_REPO,
  APP_RELEASES_API,
  UPDATE_CACHE_KEY,
  UPDATE_CACHE_MS,
} from "../../config";
import { isNativeApp } from "../../lib/platform";
import type { AppUpdate, GitHubRelease } from "../../types";
import { AppUpdater } from "./plugin";
import { updaterState } from "./state";

export function getCurrentAppVersion(): string {
  return updaterState.currentAppVersion;
}

function normalizedVersion(raw: string): number[] {
  const parts = String(raw || "")
    .trim()
    .replace(/^v/i, "")
    .split(/[._+-]/)
    .slice(0, 3)
    .map((part) => parseInt(part, 10) || 0);
  while (parts.length < 3) parts.push(0);
  return parts;
}

export function compareAppVersions(a: string, b: string): number {
  const pa = normalizedVersion(a);
  const pb = normalizedVersion(b);
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i]! > pb[i]! ? 1 : -1;
  }
  return 0;
}

export async function resolveCurrentVersion(): Promise<string> {
  if (updaterState.currentVersionResolved) return updaterState.currentAppVersion;
  if (isNativeApp()) {
    try {
      const { App } = await import("@capacitor/app");
      const info = await App.getInfo();
      if (info?.version) updaterState.currentAppVersion = info.version;
    } catch {
      /* keep the build-time version */
    }
  }
  updaterState.currentVersionResolved = true;
  return updaterState.currentAppVersion;
}

function isGithubPageUrl(raw: string): boolean {
  try {
    const url = new URL(raw);
    return (
      url.protocol === "https:" &&
      url.hostname === "github.com" &&
      url.pathname.includes(`/${APP_RELEASE_REPO}/releases`)
    );
  } catch {
    return false;
  }
}

function isGithubApkUrl(raw: string): boolean {
  try {
    const url = new URL(raw);
    const hostOk = url.hostname === "github.com" || url.hostname.endsWith(".githubusercontent.com");
    return (
      url.protocol === "https:" &&
      hostOk &&
      url.pathname.includes("/releases/download/") &&
      /\.apk$/i.test(url.pathname)
    );
  } catch {
    return false;
  }
}

function readUpdateCache(): { at: number; update: AppUpdate | null } | null {
  try {
    const raw = localStorage.getItem(UPDATE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { at?: unknown; update?: unknown };
    if (typeof parsed.at !== "number") return null;
    if (parsed.update === null) return { at: parsed.at, update: null };
    if (!parsed.update || typeof parsed.update !== "object") return null;
    const u = parsed.update as Partial<AppUpdate>;
    if (
      typeof u.version !== "string" ||
      typeof u.tag !== "string" ||
      typeof u.apkUrl !== "string" ||
      typeof u.pageUrl !== "string" ||
      !isGithubPageUrl(u.pageUrl) ||
      !isGithubApkUrl(u.apkUrl)
    ) {
      return null;
    }
    return {
      at: parsed.at,
      update: {
        version: u.version,
        tag: u.tag,
        notes: typeof u.notes === "string" ? u.notes : "",
        pageUrl: u.pageUrl,
        apkUrl: u.apkUrl,
        apkSize: typeof u.apkSize === "number" ? u.apkSize : 0,
        publishedAt: typeof u.publishedAt === "string" ? u.publishedAt : "",
      },
    };
  } catch {
    return null;
  }
}

function writeUpdateCache(update: AppUpdate | null) {
  try {
    localStorage.setItem(UPDATE_CACHE_KEY, JSON.stringify({ at: Date.now(), update }));
  } catch {
    /* storage may be unavailable */
  }
}

const VIVO_RELEASE_TAG = /^android-(\d[\w.+-]*)-vivo$/i;

function parseReleaseTag(tag: string): { version: string; vivo: boolean } | null {
  if (tag.startsWith(APP_RELEASE_PREFIX)) {
    const version = tag.slice(APP_RELEASE_PREFIX.length);
    return version ? { version, vivo: false } : null;
  }
  // Same-version device-specific builds use android-<version>-vivo so older
  // clients (which only read android-v* tags) never pick them up.
  const vivoMatch = VIVO_RELEASE_TAG.exec(tag);
  if (vivoMatch?.[1]) return { version: vivoMatch[1], vivo: true };
  return null;
}

async function isVivoDevice(): Promise<boolean> {
  try {
    const info = await AppUpdater.getInstallInfo();
    return Boolean(info?.vivo);
  } catch {
    return false;
  }
}

async function fetchLatestAppRelease(): Promise<AppUpdate | null> {
  let status: number;
  let text: string;
  if (isNativeApp()) {
    const r = await CapacitorHttp.request({
      url: APP_RELEASES_API,
      method: "GET",
      headers: {
        Accept: "application/vnd.github+json",
        "User-Agent": "EI-Admin-Android",
      },
      responseType: "text",
    });
    status = r.status;
    text = typeof r.data === "string" ? r.data : JSON.stringify(r.data ?? "");
  } else {
    const r = await fetch(APP_RELEASES_API, {
      headers: { Accept: "application/vnd.github+json" },
      cache: "no-store",
    });
    status = r.status;
    text = await r.text();
  }
  if (status !== 200) throw new Error(`GitHub releases returned ${status}`);
  const list = JSON.parse(text) as unknown;
  if (!Array.isArray(list)) throw new Error("Unexpected releases response");
  const vivoDevice = isNativeApp() ? await isVivoDevice() : false;
  let release: GitHubRelease | undefined;
  let tag = "";
  let version = "";
  for (const item of list as GitHubRelease[]) {
    if (!item || item.draft || item.prerelease) continue;
    if (typeof item.tag_name !== "string") continue;
    const parsed = parseReleaseTag(item.tag_name);
    if (!parsed) continue;
    // The vivo/iQOO-only installer-fix release is hidden from other phones.
    if (parsed.vivo && !vivoDevice) continue;
    if (!(item.assets || []).some((asset) => /\.apk$/i.test(asset?.name || ""))) continue;
    release = item;
    tag = item.tag_name;
    version = parsed.version;
    break;
  }
  if (!release || !tag) return null;
  const asset = (release.assets || []).find((item) => /\.apk$/i.test(item?.name || ""));
  if (!asset || typeof asset.browser_download_url !== "string") return null;
  if (!isGithubApkUrl(asset.browser_download_url)) return null;
  return {
    version,
    tag,
    notes: typeof release.body === "string" ? release.body : "",
    pageUrl:
      typeof release.html_url === "string" && isGithubPageUrl(release.html_url)
        ? release.html_url
        : `https://github.com/${APP_RELEASE_REPO}/releases`,
    apkUrl: asset.browser_download_url,
    apkSize: typeof asset.size === "number" ? asset.size : 0,
    publishedAt: typeof release.published_at === "string" ? release.published_at : "",
  };
}

export async function getLatestAppRelease(force: boolean): Promise<AppUpdate | null> {
  if (!force) {
    const cached = readUpdateCache();
    if (cached && Date.now() - cached.at < UPDATE_CACHE_MS) return cached.update;
  }
  const latest = await fetchLatestAppRelease();
  writeUpdateCache(latest);
  return latest;
}
