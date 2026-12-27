

import { state } from "../state";

export const app = document.getElementById("app")!;
export const topActions = document.getElementById("top-actions")!;

export function viewEl(): HTMLElement {
  return document.getElementById("tab-body") || app;
}

export function prefersReduced(): boolean {
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

export function esc(s: unknown): string {
  return String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string
  );
}

export function setFlash(kind: "ok" | "err", text: string) {
  state.flash = { kind, text };
}

export function flashHtml(): string {
  if (!state.flash) return "";
  return `<div class="msg${state.flash.kind === "err" ? " msg--error" : ""}" role="status">${esc(state.flash.text)}</div>`;
}

export function chip(status: string): string {
  return `<span class="chip chip--${esc(status)}">${esc(status)}</span>`;
}

/** Set a submit button into a spinner/disabled state (or restore it). */
export function setBusy(btn: HTMLButtonElement | null, on: boolean, busyLabel?: string) {
  if (!btn) return;
  if (on) {
    if (!btn.dataset.label) btn.dataset.label = btn.innerHTML;
    btn.disabled = true;
    btn.classList.add("is-busy");
    btn.innerHTML = `<span class="spinner" aria-hidden="true"></span><span>${esc(busyLabel || "Sending…")}</span>`;
  } else {
    btn.disabled = false;
    btn.classList.remove("is-busy");
    if (btn.dataset.label) {
      btn.innerHTML = btn.dataset.label;
      delete btn.dataset.label;
    }
  }
}

export function safeNextUrl(raw: string | null): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw, location.origin);
    if (url.origin !== location.origin) return null;
    return url.pathname + url.search + url.hash;
  } catch {
    return null;
  }
}

export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to the legacy path */
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}