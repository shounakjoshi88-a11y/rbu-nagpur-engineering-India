import { Capacitor } from "@capacitor/core";
import { Camera, CameraResultType, CameraSource } from "@capacitor/camera";
import { fmtBytes } from "../../lib/format";
import { supabase } from "../../lib/supabase";
import { state } from "../../state";
import { processImage } from "./process";
import type { ImageKind, ProcessedImage } from "./types";
import { uploadProcessed } from "./upload";

type ImageController = { busy: () => boolean };

export function wireImage(
  fileId: string, urlId: string, thumbId: string, previewId: string, sizeId: string,
  kind: ImageKind,
) {
  const fileEl = document.getElementById(fileId) as HTMLInputElement | null;
  const urlEl = document.getElementById(urlId) as HTMLInputElement | null;
  const thumbEl = document.getElementById(thumbId) as HTMLInputElement | null;
  const preview = document.getElementById(previewId) as HTMLImageElement | null;
  const sizeEl = document.getElementById(sizeId);
  const form = fileEl?.closest("form");
  const trigger = fileEl?.closest<HTMLElement>(".dropzone")?.querySelector<HTMLButtonElement>("[data-pick]");
  const controller: ImageController = { busy: () => form?.dataset.uploading === "1" };
  if (!fileEl) return controller;

  let previewUrl = "";
  let runId = 0;

  const setState = (state: "idle" | "working" | "done" | "error", message: string) => {
    if (sizeEl) {
      sizeEl.textContent = message;
      sizeEl.dataset.state = state;
    }
    if (form) {
      if (state === "working") form.dataset.uploading = "1";
      if (state === "idle" || state === "done" || state === "error") delete form.dataset.uploading;
    }
    if (trigger) {
      trigger.disabled = state === "working";
      trigger.textContent = state === "working" ? "Uploading…" : state === "done" ? "Replace photo" : "Choose photo";
    }
    const zone = fileEl.closest<HTMLElement>(".dropzone");
    if (zone) {
      zone.dataset.state = state;
    }
  };

  const handle = async (file: File) => {
    const myRun = ++runId;
    if (urlEl) urlEl.value = "";
    if (thumbEl) thumbEl.value = "";
    if (preview) {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      previewUrl = URL.createObjectURL(file);
      preview.src = previewUrl;
      preview.hidden = false;
    }
    setState("working", "Compressing on your device…");
    try {
      const processed: ProcessedImage = await processImage(file, kind);
      if (myRun !== runId) return;
      setState("working", `Uploading ${fmtBytes(processed.blob.size)} + thumbnail in parallel…`);
      const { url, thumbUrl } = await uploadProcessed(supabase, state.profile!.id, kind, processed);
      if (myRun !== runId) return;
      if (urlEl) urlEl.value = url;
      if (thumbEl) thumbEl.value = thumbUrl;
      const saved = processed.originalBytes > 0
        ? Math.max(0, Math.round((1 - (processed.blob.size + processed.thumb.size) / processed.originalBytes) * 100))
        : 0;
      setState(
        "done",
        `Ready · ${fmtBytes(processed.originalBytes)} → ${fmtBytes(processed.blob.size)} + ${fmtBytes(processed.thumb.size)} thumb · ${processed.width}×${processed.height}${saved > 0 ? ` · ${saved}% smaller` : ""}`,
      );
    } catch (err) {
      if (myRun !== runId) return;
      if (urlEl) urlEl.value = "";
      if (thumbEl) thumbEl.value = "";
      setState("error", err instanceof Error ? err.message : "Upload failed");
    }
  };

  const pickNative = async () => {
    if (form?.dataset.uploading === "1") return;
    try {
      const photo = await Camera.getPhoto({
        source: CameraSource.Photos,
        resultType: CameraResultType.Base64,
        quality: 92,
        width: 2400,
        correctOrientation: true,
        allowEditing: false,
      });
      if (!photo.base64String) return;
      const bin = atob(photo.base64String);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      if (bytes.byteLength > 20 * 1024 * 1024) {
        setState("error", `File too large (${fmtBytes(bytes.byteLength)}). Max 20 MB before compression.`);
        return;
      }
      const format = (photo.format || "jpeg").toLowerCase();
      const mime = format === "png" ? "image/png" : format === "webp" ? "image/webp" : "image/jpeg";
      const file = new File([bytes], `photo.${format === "jpeg" ? "jpg" : format}`, { type: mime });
      await handle(file);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Photo pick failed";
      if (!/cancel/i.test(msg)) setState("error", msg);
    }
  };

  if (Capacitor.isNativePlatform()) {
    // Native gallery pick via Camera plugin: returns base64 bytes we own,
    // avoiding SAF file-input quirks on older Android WebViews.
    if (trigger) trigger.addEventListener("click", () => void pickNative());
    else
      fileEl.addEventListener("click", (e) => {
        e.preventDefault();
        void pickNative();
      });
    return controller;
  }

  if (trigger) trigger.addEventListener("click", () => fileEl.click());
  fileEl.addEventListener("change", async () => {
    const file = fileEl.files?.[0];
    if (!file) return;
    if (file.size > 20 * 1024 * 1024) {
      setState("error", `File too large (${fmtBytes(file.size)}). Max 20 MB before compression.`);
      fileEl.value = "";
      return;
    }
    await handle(file);
    fileEl.value = "";
  });
  return controller;
}
