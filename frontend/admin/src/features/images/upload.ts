import type { SupabaseClient } from "@supabase/supabase-js";
import { extFor } from "./process";
import type { ImageKind, ProcessedImage, UploadResult } from "./types";

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function uploadOne(
  supabase: SupabaseClient,
  path: string,
  blob: Blob,
): Promise<void> {
  let lastError = "Upload failed";
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await supabase.storage.from("content-images").upload(path, blob, {
        contentType: blob.type || "image/webp",
        cacheControl: "31536000",
        upsert: false,
      });
      if (!res.error) return;
      lastError = res.error.message || lastError;
      // A duplicate path (clock skew / retry) is not recoverable by retrying
      // the same path, but our callers pass a fresh timestamp so treat it as
      // retryable only once after a short pause.
    } catch (err) {
      lastError = err instanceof Error ? err.message : lastError;
    }
    if (attempt === 0) await sleep(450);
  }
  throw new Error(lastError);
}

/** Upload main + thumbnail in parallel (one retry each). */
export async function uploadProcessed(
  supabase: SupabaseClient,
  userId: string,
  kind: ImageKind,
  img: ProcessedImage,
): Promise<UploadResult> {
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const base = `${userId}/${kind}/${stamp}`;
  const mainPath = `${base}.${extFor(img.blob)}`;
  const thumbPath = `${base}-thumb.${extFor(img.thumb)}`;
  await Promise.all([
    uploadOne(supabase, mainPath, img.blob),
    uploadOne(supabase, thumbPath, img.thumb),
  ]);
  const bucket = supabase.storage.from("content-images");
  return {
    url: bucket.getPublicUrl(mainPath).data.publicUrl,
    thumbUrl: bucket.getPublicUrl(thumbPath).data.publicUrl,
  };
}
