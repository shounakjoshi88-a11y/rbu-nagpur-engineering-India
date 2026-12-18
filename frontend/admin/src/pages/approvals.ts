import { api } from "../lib/api";
import { esc, flashHtml, setBusy, setFlash, viewEl } from "../lib/dom";
import { eventTimeframe, fmtEventDate } from "../lib/format";
import { renderMain } from "../router";
import { state } from "../state";
import type { ApprovalRow } from "../types";

/** Only allow same-origin relative paths and our own storage host as link targets. */
function safeImageHref(raw: string): string {
  try {
    const url = new URL(raw, location.origin);
    if (url.origin === location.origin) return raw;
    if (url.protocol === "https:" && url.hostname.endsWith(".supabase.co")) return raw;
  } catch {
    /* fall through */
  }
  return "#";
}

export async function renderApprovals(token: number) {
  viewEl().innerHTML = `<div class="pagehead"><span class="eyebrow">Owner</span><h1>Approval queue</h1></div>${flashHtml()}<div class="skeleton-list" aria-label="Loading approvals"><span></span><span></span></div>`;
  const r = await api<{ data: ApprovalRow[] }>("/approvals?decision=pending");
  if (token !== state.tabRender) return;
  const rows = r.body.data || [];
  viewEl().innerHTML = `<div class="pagehead"><span class="eyebrow">Owner</span><h1>Approval queue</h1><p class="muted">${rows.length ? `${rows.length} submission${rows.length === 1 ? "" : "s"} waiting for your decision.` : "Nothing waiting right now."}</p></div>${flashHtml()}
    ${rows.length ? `<div class="approval-list">${rows.map((a) => {
      const tf = a.subject_type === "event" ? eventTimeframe(a.subject_starts_at) : null;
      return `<article class="card approval" data-appr="${esc(a.id)}">
        <header class="approval__head">
          <span class="kindchip">${esc(a.subject_type)}</span>
          ${tf ? `<span class="chip chip--${tf === "Upcoming" ? "approved" : "draft"}">${esc(tf)}</span>` : ""}
          <span class="muted approval__by">by ${esc(a.submitter?.full_name || a.submitter?.email || "unknown")}</span>
        </header>
        <h3>${esc(a.subject_title || a.subject_id)}</h3>
        ${a.subject_type === "event" ? `<p class="muted rowmeta">${a.subject_starts_at ? `${esc(fmtEventDate(a.subject_starts_at))}${a.subject_ends_at ? ` → ${esc(fmtEventDate(a.subject_ends_at))}` : ""}` : "No date set (will show under Past events)"}${a.subject_venue ? ` · ${esc(a.subject_venue)}` : ""}</p>` : ""}
        ${a.subject_image_url ? `<a class="approval__media" href="${esc(safeImageHref(a.subject_image_url))}" target="_blank" rel="noopener noreferrer"><img src="${esc(a.subject_image_thumb_url || a.subject_image_url)}" ${a.subject_image_thumb_url ? `srcset="${esc(a.subject_image_thumb_url)} 480w, ${esc(a.subject_image_url)} 1600w" sizes="(max-width:800px) 100vw, 620px"` : ""} alt="" loading="lazy" decoding="async"></a>` : ""}
        ${a.subject_description ? `<p class="approval__desc">${esc(a.subject_description)}</p>` : ""}
        <div class="field approval__comment"><label for="comment-${esc(a.id)}">Comment <small>optional · included in the decision notification</small></label>
          <input id="comment-${esc(a.id)}" name="comment" placeholder="Note for the submitter" maxlength="500"></div>
        <div class="btnrow approval__actions">
          <button class="btn btn--sm" data-decide="approved" type="button"><svg width="16" height="16" aria-hidden="true"><use href="/icons.svg#check"></use></svg>Approve &amp; publish</button>
          <button class="btn btn--ghost btn--sm" data-decide="rejected" type="button"><svg width="16" height="16" aria-hidden="true"><use href="/icons.svg#x"></use></svg>Reject</button>
        </div>
      </article>`;
    }).join("")}</div>` : `<div class="card emptycard"><span class="emptycard__icon"><svg width="28" height="28" aria-hidden="true"><use href="/icons.svg#clipboard-check"></use></svg></span><h2>Queue is clear</h2><p class="muted">New events, team profiles and candidates will land here for review.</p></div>`}`;
  viewEl().querySelectorAll<HTMLElement>("[data-appr]").forEach((el) => {
    el.querySelectorAll<HTMLButtonElement>("[data-decide]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (btn.disabled) return;
        const id = el.getAttribute("data-appr")!;
        const comment = el.querySelector<HTMLInputElement>('input[name="comment"]')?.value.trim() || "";
        const decision = btn.getAttribute("data-decide") as "approved" | "rejected";
        const buttons = [...el.querySelectorAll<HTMLButtonElement>("[data-decide]")];
        buttons.forEach((b) => (b.disabled = true));
        setBusy(btn, true, decision === "approved" ? "Publishing…" : "Rejecting…");
        let ok = false;
        try {
          const res = await api<{ error?: string }>(`/approvals/${id}/decide`, "POST", { decision, comment });
          if (res.status === 200) {
            ok = true;
            if (decision === "approved") {
              const row = rows.find((x) => x.id === id);
              const tf = row?.subject_type === "event" ? eventTimeframe(row.subject_starts_at) : null;
              setFlash("ok", tf === "Past" ? "Approved and published under Past events." : tf ? `Approved and published under ${tf} events.` : "Approved and published.");
            } else {
              setFlash("ok", "Rejected. The submitter can fix it and resubmit.");
            }
          } else {
            setFlash("err", res.body.error || "Decision failed");
          }
        } catch {
          setFlash("err", "Network error. Check your connection and try again.");
        }
        if (!ok) {
          buttons.forEach((b) => (b.disabled = false));
          setBusy(btn, false);
          return;
        }
        renderMain();
      });
    });
  });
}
