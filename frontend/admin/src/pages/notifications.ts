import { BELL_SVG } from "../components/ui/icons";
import { notifKind, refreshNotifBadge } from "../features/notifications";
import { api } from "../lib/api";
import { esc, flashHtml, setBusy, viewEl } from "../lib/dom";
import { timeAgo } from "../lib/format";
import { renderMain } from "../router";
import { state } from "../state";
import type { NotifRow } from "../types";

export async function renderNotifications(token: number) {
  viewEl().innerHTML = `<div class="pagehead"><span class="eyebrow">Inbox</span><h1>Notifications</h1></div>${flashHtml()}<div class="skeleton-list" aria-label="Loading notifications"><span></span><span></span><span></span></div>`;
  const r = await api<{ data: NotifRow[] }>("/notifications");
  if (token !== state.tabRender) return;
  const rows = r.body.data || [];
  const unread = rows.filter((n) => !n.is_read).length;
  viewEl().innerHTML = `<div class="pagehead"><span class="eyebrow">Inbox</span><h1>Notifications</h1><p class="muted">${unread ? `${unread} unread update${unread === 1 ? "" : "s"}` : "You're up to date."}</p></div>${flashHtml()}
    ${unread ? `<div class="toolrow"><span class="countpill countpill--live">${unread} unread</span><button class="btn btn--ghost btn--sm" id="read-all-btn" type="button"><svg width="16" height="16" aria-hidden="true"><use href="/icons.svg#check"></use></svg>Mark all read</button></div>` : ""}
    ${rows.length ? `<div class="notif-list">${rows.map((n) => {
      const k = notifKind(n);
      return `<button type="button" class="notif${n.is_read ? "" : " is-unread"}" data-notif-id="${esc(n.id)}" data-notif-type="${esc(n.type)}" aria-label="${esc(n.title)}">
        <span class="notif__icon notif__icon--${k.cls}">${k.svg}</span>
        <span class="notif__body">
          <span class="notif__title">${esc(n.title)}</span>
          ${n.body ? `<span class="notif__text">${esc(n.body)}</span>` : ""}
          <span class="notif__meta">${n.is_read ? "" : '<span class="notif__dot" aria-hidden="true"></span>'}${esc(timeAgo(n.created_at))}</span>
        </span>
      </button>`;
    }).join("")}</div>` : `<div class="card notif-empty"><div class="notif-empty__icon">${BELL_SVG.replace('width="22" height="22"', 'width="30" height="30"')}</div><h2>All caught up</h2><p class="muted">New approval requests and decisions will appear here.</p></div>`}`;
  document.getElementById("read-all-btn")?.addEventListener("click", async (ev) => {
    const btn = ev.currentTarget as HTMLButtonElement;
    setBusy(btn, true, "Marking…");
    await api("/notifications/read-all", "POST", {});
    void refreshNotifBadge();
    renderMain();
  });
  viewEl().querySelectorAll("[data-notif-id]").forEach((card) => {
    card.addEventListener("click", async () => {
      const id = card.getAttribute("data-notif-id")!;
      const type = card.getAttribute("data-notif-type") || "";
      const row = rows.find((x) => x.id === id);
      if (row && !row.is_read) {
        await api(`/notifications/${id}/read`, "POST", {});
        void refreshNotifBadge();
      }
      if (type === "approval.requested" && state.profile?.role === "owner") state.tab = "approvals";
      else if (type === "approval.decided") state.tab = "mine";
      renderMain();
    });
  });
}
