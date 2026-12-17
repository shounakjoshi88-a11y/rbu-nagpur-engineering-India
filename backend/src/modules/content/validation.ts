import { isEmail } from "../../utils/http.js";

const SUPABASE_IMAGE_PREFIX =
  "https://oyqaczokmcryycxbwjia.supabase.co/storage/v1/object/public/content-images/";

const IMAGE_FIELDS = new Set(["image_url", "image_thumb_url", "photo_url", "photo_thumb_url"]);

function isSafeImageUrl(value: string): boolean {
  if (value.length > 2000) return false;
  if (/[\s"'<>\\?#]/.test(value)) return false;
  let rest: string;
  if (value.startsWith(SUPABASE_IMAGE_PREFIX)) {
    rest = value.slice(SUPABASE_IMAGE_PREFIX.length);
  } else if (value.startsWith("/media/")) {
    rest = value.slice("/media/".length);
  } else {
    return false;
  }
  if (!rest || rest.startsWith("/") || rest.endsWith("/")) return false;
  if (rest.includes("..") || rest.includes("//") || rest.includes("\\")) return false;
  return /^[A-Za-z0-9._~%!$&()*+,;=:@/-]+$/.test(rest);
}

function isHttpsUrlOn(value: string, hosts: string[]): boolean {
  if (value.length > 500) return false;
  if (/[\s"'<>\\]/.test(value)) return false;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return false;
    if (url.username || url.password || url.port) return false;
    if (!hosts.includes(url.hostname.toLowerCase())) return false;
    return url.pathname.length > 1;
  } catch {
    return false;
  }
}

const LINKEDIN_HOSTS = ["linkedin.com", "www.linkedin.com"];
const INSTAGRAM_HOSTS = ["instagram.com", "www.instagram.com"];

/** Extract storage object paths from image URL columns on a content row. */
export function storagePathsFromRow(row: Record<string, unknown>): string[] {
  const out = new Set<string>();
  for (const [key, value] of Object.entries(row)) {
    if (typeof value !== "string" || !/(image|photo).*_url$/.test(key)) continue;
    const m = value.match(/\/storage\/v1\/object\/(?:public|sign)\/content-images\/([^?#]+)/);
    if (!m) continue;
    try {
      out.add(decodeURIComponent(m[1]));
    } catch {
      out.add(m[1]);
    }
  }
  return [...out];
}

export function validateRow(
  row: Record<string, unknown>,
  titleField: string,
  isCreate: boolean,
  requiredFields: string[] = [],
): string | null {
  for (const [k, v] of Object.entries(row)) {
    if (k === "starts_at" || k === "ends_at") {
      if (v === null || v === undefined) continue;
      if (typeof v !== "string" || Number.isNaN(Date.parse(v))) return `${k} must be a valid date-time`;
      // Allow legitimate past dates (backfilled/corrected events) but block
      // absurd typo years from date-picker wheel spins.
      const t = Date.parse(v);
      const min = Date.UTC(2020, 0, 1);
      const max = Date.now() + 5 * 365.25 * 24 * 60 * 60 * 1000;
      if (t < min || t > max) return `${k} is outside the allowed date range`;
      continue;
    }
    if (typeof v === "string") {
      const cap = k === "body" || k === "description" ? 20000 : 2000;
      if (v.length > cap) return `${k} is too long`;
      if (IMAGE_FIELDS.has(k)) {
        if (!isSafeImageUrl(v)) return `${k} must be an uploaded image URL`;
      } else if (k === "linkedin_url") {
        if (!isHttpsUrlOn(v, LINKEDIN_HOSTS)) return `${k} must be a LinkedIn profile URL`;
      } else if (k === "instagram_url") {
        if (!isHttpsUrlOn(v, INSTAGRAM_HOSTS)) return `${k} must be an Instagram profile URL`;
      } else if (k === "email") {
        if (v !== "" && !isEmail(v)) return `${k} must be a valid email address`;
      }
    } else if (v !== null && v !== undefined) {
      if (k === "sort_order") {
        if (typeof v !== "number" || !Number.isInteger(v) || v < 0 || v > 100000) return "sort_order must be an integer 0-100000";
      } else if (typeof v !== "string") {
        return `${k} must be a string`;
      }
    }
  }
  if (isCreate || row[titleField] !== undefined) {
    const t = row[titleField];
    if (typeof t !== "string" || !t.trim()) return `${titleField} is required`;
    if (t.trim().length > 200) return `${titleField} is too long`;
  }
  for (const f of requiredFields) {
    if (isCreate || f in row) {
      const v = row[f];
      if (v === null || v === undefined || (typeof v === "string" && !v.trim())) {
        return `${f} is required`;
      }
    }
  }
  if (row.starts_at && row.ends_at) {
    if (Date.parse(row.ends_at as string) < Date.parse(row.starts_at as string)) {
      return "ends_at must be at or after starts_at";
    }
  }
  return null;
}
