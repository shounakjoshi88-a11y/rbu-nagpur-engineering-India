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
