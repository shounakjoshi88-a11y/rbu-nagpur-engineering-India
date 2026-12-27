import type { Session } from "@supabase/supabase-js";
import { esc } from "../../lib/dom";
import { state } from "../../state";
import type { Profile } from "../../types";

function initialsFor(p: Profile): string {
  const name = p.full_name || p.email.split("@")[0] || "";
  const parts = name.split(/[\s._-]+/).filter(Boolean);
  const ini = parts.slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");
  return ini || "EI";
}

function avatarUrlFor(s: Session | null): string | null {
  const meta = (s?.user?.user_metadata || {}) as Record<string, unknown>;
  const raw = meta.avatar_url ?? meta.picture;
  if (typeof raw !== "string" || !raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:") return null;
    const host = url.hostname.toLowerCase();
    if (host !== "googleusercontent.com" && !host.endsWith(".googleusercontent.com")) return null;
    return url.href;
  } catch {
    return null;
  }
}

export function avatarContent(p: Profile): string {
  const initials = esc(initialsFor(p));
  const url = avatarUrlFor(state.session);
  if (!url) return initials;
  return `<img class="avatar-img" src="${esc(url)}" alt="" referrerpolicy="no-referrer" data-avatar-img><span class="avatar-fallback" hidden>${initials}</span>`;
}

export function bindAvatarFallback(root: ParentNode): void {
  root.querySelectorAll<HTMLImageElement>("img[data-avatar-img]").forEach((img) => {
    img.addEventListener(
      "error",
      () => {
        const fallback = img.nextElementSibling as HTMLElement | null;
        if (fallback && fallback.classList.contains("avatar-fallback")) {
          img.remove();
          fallback.hidden = false;
        } else {
          img.remove();
        }
      },
      { once: true },
    );
  });
}
