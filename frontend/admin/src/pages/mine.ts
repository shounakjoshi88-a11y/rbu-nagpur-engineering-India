import { refreshNotifBadge } from "../features/notifications";
import { api } from "../lib/api";
import { chip, esc, flashHtml, setBusy, setFlash, viewEl } from "../lib/dom";
import { eventTimeframe, fmtEventDate, toLocalInputValue } from "../lib/format";
import { renderMain } from "../router";
import { state } from "../state";
import type { SubItem } from "../types";

export async function renderMine(token: number) {
  viewEl().innerHTML = `<div class="pagehead"><span class="eyebrow">Submissions</span><h1>My submissions</h1></div>${flashHtml()}<div class="skeleton-list" aria-label="Loading submissions"><span></span><span></span><span></span></div>`;
  const [events, team, juniors] = await Promise.all([
    api<{ data: SubItem[] }>("/events?mine=1"),
    api<{ data: SubItem[] }>("/team-members?mine=1"),
    api<{ data: SubItem[] }>("/juniors?mine=1"),
  ]);
  if (token !== state.tabRender) return;
  const isOwner = state.profile?.role === "owner";

  const section = (
    title: string,
    iconName: string,
    rows: SubItem[] | undefined,
    label: (r: SubItem) => string,
    kind: string,
  ) => {
    const list = rows || [];
    return `<section class="subsec">
      <div class="subsec__head">
        <h2><svg width="18" height="18" aria-hidden="true"><use href="/icons.svg#${iconName}"></use></svg>${title}</h2>
        <span class="countpill">${list.length}</span>
      </div>
      <div class="card listcard">
      ${list.length ? list.map((r) => {
        const canSubmit = r.status === "draft" || r.status === "rejected";
        const timeframe = eventTimeframe(r.starts_at);
        const dateHtml = kind === "events"
          ? `<div class="muted rowmeta">${r.starts_at ? `${esc(fmtEventDate(r.starts_at))} · ${timeframe}` : "No date set"}</div>${canSubmit ? `
            <details class="datefix">
              <summary>Fix date</summary>
              <div class="datefix__body">
                <label class="checkrow" for="past-${esc(r.id)}"><input type="checkbox" id="past-${esc(r.id)}" data-past-toggle="${esc(r.id)}" ${timeframe !== "Upcoming" ? "checked" : ""}> Past event (already happened)</label>
                <div class="datefix__row">
                  <input type="datetime-local" min="${timeframe === "Upcoming" ? toLocalInputValue(new Date().toISOString()) : "2020-01-01T00:00"}" max="${toLocalInputValue(new Date(Date.now() + 5 * 365.25 * 864e5).toISOString())}" data-date-input="${esc(r.id)}" value="${esc(toLocalInputValue(r.starts_at))}" aria-label="Start date and time">
                  <button class="btn btn--ghost btn--sm" type="button" data-savedate="${esc(r.id)}">Save date</button>
                </div>
                <span class="muted" data-date-preview="${esc(r.id)}"></span>
              </div>
            </details>` : ""}`
          : "";
        return `<div class="rowitem">
          <div class="rowitem__top"><b>${esc(label(r))}</b>${chip(r.status)}</div>
          ${dateHtml}
          <div class="btnrow">
            ${canSubmit && kind !== "juniors" ? `<button class="btn btn--ghost btn--sm" type="button" data-resubmit="${kind}/${esc(r.id)}"><svg width="16" height="16" aria-hidden="true"><use href="/icons.svg#send"></use></svg>Submit for approval</button>` : ""}
            ${isOwner ? `<button class="btn btn--ghost btn--sm btn--danger" type="button" data-delete="${kind}/${esc(r.id)}" data-title="${esc(label(r))}"><svg width="16" height="16" aria-hidden="true"><use href="/icons.svg#trash-2"></use></svg>Delete</button>` : ""}
          </div>
        </div>`;
      }).join("") : `<div class="emptycard emptycard--inline"><span class="emptycard__icon"><svg width="22" height="22" aria-hidden="true"><use href="/icons.svg#inbox"></use></svg></span><p class="muted">Nothing here yet.</p></div>`}
      </div>
    </section>`;
  };

  viewEl().innerHTML = `<div class="pagehead"><span class="eyebrow">Submissions</span><h1>My submissions</h1><p class="muted">Track approvals and fix anything the owner sends back.</p></div>${flashHtml()}
    ${section("Events", "square-pen", events.body.data, (r) => String(r.title || "Untitled event"), "events")}
    ${section("Team profiles", "users-round", team.body.data, (r) => String(r.name || "Unnamed"), "team-members")}
    ${section("Candidates", "circle-user-round", juniors.body.data, (r) => `${String(r.full_name || "")} — ${String(r.email || "")}`, "juniors")}`;

  viewEl().querySelectorAll<HTMLButtonElement>("[data-resubmit]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (btn.disabled) return;
      setBusy(btn, true, "Submitting…");
      const path = btn.getAttribute("data-resubmit")!;
      try {
        const r = await api<{ error?: string }>(`/${path}/submit`, "POST", {});
        if (r.status === 201 || r.status === 200) {
          setFlash("ok", "Sent to the owner for approval.");
        } else {
          setFlash("err", r.body.error || "Could not submit");
        }
      } catch {
        setFlash("err", "Network error. Check your connection and try again.");
      }
      renderMain();
    });
  });

  viewEl().querySelectorAll<HTMLButtonElement>("[data-delete]").forEach((btn) => {
    let armed = false;
    let armTimer: number | undefined;
    btn.addEventListener("click", async () => {
      if (!armed) {
        armed = true;
        btn.dataset.armed = "1";
        btn.innerHTML = `<svg width="16" height="16" aria-hidden="true"><use href="/icons.svg#alert-circle"></use></svg>Tap again to delete`;
        armTimer = window.setTimeout(() => {
          armed = false;
          delete btn.dataset.armed;
          btn.innerHTML = `<svg width="16" height="16" aria-hidden="true"><use href="/icons.svg#trash-2"></use></svg>Delete`;
        }, 4000);
        return;
      }
      window.clearTimeout(armTimer);
      if (btn.disabled) return;
      setBusy(btn, true, "Deleting…");
      const path = btn.getAttribute("data-delete")!;
      try {
        const r = await api<{ error?: string }>(`/${path}`, "DELETE");
        if (r.status === 200) {
          setFlash("ok", `Deleted “${btn.getAttribute("data-title") || "item"}”.`);
          void refreshNotifBadge();
        } else {
          setFlash("err", r.body.error || "Could not delete");
        }
      } catch {
        setFlash("err", "Network error. Check your connection and try again.");
      }
      renderMain();
    });
  });

  viewEl().querySelectorAll<HTMLInputElement>("[data-date-input]").forEach((input) => {
    input.addEventListener("input", () => {
      const id = input.getAttribute("data-date-input")!;
      const preview = viewEl().querySelector(`[data-date-preview="${id}"]`);
      if (!preview) return;
      if (!input.value) {
        preview.textContent = "Pick a date to preview where it will appear.";
        return;
      }
      const iso = new Date(input.value).toISOString();
      preview.textContent = `${eventTimeframe(iso)} · ${fmtEventDate(iso)}`;
    });
  });
  viewEl().querySelectorAll<HTMLInputElement>("[data-past-toggle]").forEach((toggle) => {
    toggle.addEventListener("change", () => {
      const id = toggle.getAttribute("data-past-toggle")!;
      const input = viewEl().querySelector<HTMLInputElement>(`[data-date-input="${id}"]`);
      if (!input) return;
      const minVal = toggle.checked ? "2020-01-01T00:00" : toLocalInputValue(new Date().toISOString());
      input.min = minVal;
      if (input.value && input.value < minVal) input.value = "";
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  });
  viewEl().querySelectorAll<HTMLButtonElement>("[data-savedate]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (btn.disabled) return;
      const id = btn.getAttribute("data-savedate")!;
      const input = viewEl().querySelector<HTMLInputElement>(`[data-date-input="${id}"]`);
      const val = input?.value || "";
      if (!val) {
        setFlash("err", "Pick a date and time first");
        renderMain();
        return;
      }
      const startsAt = new Date(val).toISOString();
      const toggle = viewEl().querySelector<HTMLInputElement>(`[data-past-toggle="${id}"]`);
      if (!toggle?.checked && new Date(startsAt) < new Date()) {
        setFlash("err", "That date is in the past. Turn on 'Past event' if this event already happened.");
        renderMain();
        return;
      }
      setBusy(btn, true, "Saving…");
      try {
        const r = await api<{ error?: string }>(`/events/${id}`, "PATCH", { starts_at: startsAt });
        if (r.status === 200) {
          setFlash("ok", `Date saved. This event will appear under ${eventTimeframe(startsAt)} events once approved.`);
        } else {
          setFlash("err", r.body.error || "Could not save date");
        }
      } catch {
        setFlash("err", "Network error. Check your connection and try again.");
      }
      renderMain();
    });
  });
}
