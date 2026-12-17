import { ALLOWED_DOMAIN } from "../config";
import { isAllowedEmail } from "../features/auth";
import { api } from "../lib/api";
import { copyText, esc, flashHtml, setBusy, setFlash, viewEl } from "../lib/dom";
import { renderMain } from "../router";
import { state } from "../state";
import type { InviteRow, Profile } from "../types";

export async function renderUsers(token: number) {
  viewEl().innerHTML = `<div class="pagehead"><span class="eyebrow">Owner</span><h1>Accounts</h1></div>${flashHtml()}<div class="skeleton-list" aria-label="Loading accounts"><span></span><span></span></div>`;
  const [r, inv] = await Promise.all([
    api<{ data: Profile[] }>("/users"),
    api<{ data: InviteRow[] }>("/users/invites"),
  ]);
  if (token !== state.tabRender) return;
  const rows = r.body.data || [];
  const invites = inv.body.data || [];
  const pending = invites.filter((i) => !i.accepted_at);
  viewEl().innerHTML = `<div class="pagehead"><span class="eyebrow">Owner</span><h1>Accounts</h1><p class="muted">Invite admins, promote owners and keep access tidy.</p></div>${flashHtml()}
    <form class="card formcard" id="invite-form" novalidate>
      <div class="formcard__head"><h3>Invite a new admin</h3><span class="hintpill">Links expire automatically</span></div>
      <p class="muted formcard__lead">Share the link with the person (WhatsApp is fine). They sign in with Google to join with the chosen role. Admin links last 7 days; owner links last 2 days.</p>
      <div class="field"><label for="inv-email">Email *</label><input id="inv-email" name="email" type="email" inputmode="email" autocapitalize="none" spellcheck="false" required placeholder="name@rbunagpur.in"></div>
      <div class="field"><label for="inv-name">Full name</label><input id="inv-name" name="full_name" placeholder="e.g. Arpit Gupta"></div>
      <div class="field"><label for="inv-role">Role</label>
        <select id="inv-role" name="role"><option value="admin">Admin — can submit content</option><option value="owner">Owner — can approve, publish and manage accounts</option></select></div>
      <div class="formcard__foot"><button class="btn" type="submit"><svg width="18" height="18" aria-hidden="true"><use href="/icons.svg#send"></use></svg>Create invite link</button></div>
      <div id="invite-result"></div>
    </form>
    <section class="subsec">
      <div class="subsec__head"><h2><svg width="18" height="18" aria-hidden="true"><use href="/icons.svg#clock"></use></svg>Pending invites</h2><span class="countpill">${pending.length}</span></div>
      <div class="card listcard">
      ${pending.length ? pending.map((i) => `
        <div class="rowitem" data-invite="${esc(i.id)}">
          <div class="rowitem__top"><b>${esc(i.email)}</b><span class="rolebadge">${esc(i.role)}</span></div>
          <div class="muted rowmeta">${i.full_name ? `${esc(i.full_name)} · ` : ""}Expires ${esc(new Date(i.expires_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }))}</div>
          <div class="btnrow"><button class="btn btn--ghost btn--sm" type="button" data-revoke><svg width="16" height="16" aria-hidden="true"><use href="/icons.svg#x"></use></svg>Revoke</button></div>
        </div>`).join("") : '<p class="muted">No pending invites.</p>'}
      </div>
    </section>
    <section class="subsec">
      <div class="subsec__head"><h2><svg width="18" height="18" aria-hidden="true"><use href="/icons.svg#users-round"></use></svg>Existing accounts</h2><span class="countpill">${rows.length}</span></div>
      <div class="card tablecard"><table>
      <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th><span class="visually-hidden">Actions</span></th></tr></thead>
      <tbody>${rows.map((u) => {
        const self = u.id === state.profile?.id;
        const banned = Boolean(u.banned);
        const moderatable = !self && u.role !== "owner";
        return `<tr data-user="${esc(u.id)}">
          <td data-label="Name">${esc(u.full_name || "—")}${self ? ' <span class="youbadge">You</span>' : ""}</td>
          <td data-label="Email">${esc(u.email)}</td>
          <td data-label="Role"><select name="role" aria-label="Role for ${esc(u.email)}" ${self ? "disabled" : ""}>
            ${["owner", "admin", "user"].map((role) => `<option value="${role}"${u.role === role ? " selected" : ""}>${role}</option>`).join("")}
          </select></td>
          <td data-label="Status">${banned
            ? `<span class="chip chip--rejected" title="${esc(u.ban_reason || "Banned")}">banned</span>`
            : '<span class="chip chip--approved">active</span>'}</td>
          <td><div class="btnrow">${self ? '<span class="muted">—</span>' : '<button class="btn btn--sm" type="button" data-save>Save</button>'}
            ${moderatable
              ? (banned
                  ? '<button class="btn btn--ghost btn--sm" type="button" data-unban><svg width="14" height="14" aria-hidden="true"><use href="/icons.svg#check"></use></svg>Unban</button>'
                  : '<button class="btn btn--danger btn--sm" type="button" data-ban><svg width="14" height="14" aria-hidden="true"><use href="/icons.svg#x"></use></svg>Ban</button>')
              : ""}</div></td>
        </tr>`;
      }).join("")}</tbody>
      </table></div>
    </section>`;
  viewEl().querySelectorAll<HTMLElement>("[data-user]").forEach((tr) => {
    tr.querySelector<HTMLButtonElement>("[data-save]")?.addEventListener("click", async (ev) => {
      const btn = ev.currentTarget as HTMLButtonElement;
      if (btn.disabled) return;
      const id = tr.getAttribute("data-user")!;
      const role = tr.querySelector<HTMLSelectElement>('select[name="role"]')?.value;
      setBusy(btn, true, "Saving…");
      try {
        const res = await api<{ error?: string }>(`/users/${id}/role`, "PATCH", { role });
        if (res.status === 200) setFlash("ok", "Role updated.");
        else setFlash("err", res.body.error || "Update failed");
      } catch {
        setFlash("err", "Network error. Check your connection and try again.");
      }
      renderMain();
    });
    tr.querySelector<HTMLButtonElement>("[data-ban]")?.addEventListener("click", async (ev) => {
      const btn = ev.currentTarget as HTMLButtonElement;
      if (btn.disabled) return;
      const id = tr.getAttribute("data-user")!;
      const email = tr.querySelector<HTMLTableCellElement>('td[data-label="Email"]')?.textContent?.trim() || "this account";
      const reason = window.prompt(`Reason for banning ${email} (required):`);
      if (reason === null) return;
      const trimmed = reason.trim();
      if (trimmed.length < 3) {
        setFlash("err", "A ban reason of at least 3 characters is required.");
        renderMain();
        return;
      }
      if (!window.confirm(`Ban ${email}? They will lose access to EI Admin immediately.`)) return;
      setBusy(btn, true, "Banning…");
      try {
        const res = await api<{ error?: string }>(`/users/${id}/ban`, "POST", { reason: trimmed });
        if (res.status === 200) setFlash("ok", `${email} was banned.`);
        else setFlash("err", res.body.error || "Ban failed");
      } catch {
        setFlash("err", "Network error. Check your connection and try again.");
      }
      renderMain();
    });
    tr.querySelector<HTMLButtonElement>("[data-unban]")?.addEventListener("click", async (ev) => {
      const btn = ev.currentTarget as HTMLButtonElement;
      if (btn.disabled) return;
      const id = tr.getAttribute("data-user")!;
      const email = tr.querySelector<HTMLTableCellElement>('td[data-label="Email"]')?.textContent?.trim() || "this account";
      setBusy(btn, true, "Unbanning…");
      try {
        const res = await api<{ error?: string }>(`/users/${id}/unban`, "POST", {});
        if (res.status === 200) setFlash("ok", `${email} was unbanned.`);
        else setFlash("err", res.body.error || "Unban failed");
      } catch {
        setFlash("err", "Network error. Check your connection and try again.");
      }
      renderMain();
    });
  });
  viewEl().querySelectorAll<HTMLElement>("[data-invite]").forEach((el) => {
    el.querySelector<HTMLButtonElement>("[data-revoke]")?.addEventListener("click", async (ev) => {
      const btn = ev.currentTarget as HTMLButtonElement;
      if (btn.disabled) return;
      const id = el.getAttribute("data-invite")!;
      setBusy(btn, true, "Revoking…");
      try {
        const res = await api<{ error?: string }>(`/users/invites/${id}`, "DELETE");
        if (res.status === 200) setFlash("ok", "Invite revoked.");
        else setFlash("err", res.body.error || "Revoke failed");
      } catch {
        setFlash("err", "Network error. Check your connection and try again.");
      }
      renderMain();
    });
  });
  const invForm = document.getElementById("invite-form") as HTMLFormElement | null;
  invForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = invForm.querySelector<HTMLButtonElement>('button[type="submit"]');
    if (btn?.disabled) return;
    invForm.querySelector(".form-alert")?.remove();
    const fd = new FormData(invForm);
    const email = String(fd.get("email") || "").trim();
    if (!email) {
      const p = document.createElement("p");
      p.className = "msg msg--error form-alert";
      p.setAttribute("role", "alert");
      p.textContent = "Enter the email address you want to invite.";
      invForm.querySelector(".formcard__foot")?.before(p);
      return;
    }
    if (!isAllowedEmail(email)) {
      const p = document.createElement("p");
      p.className = "msg msg--error form-alert";
      p.setAttribute("role", "alert");
      p.textContent = `Use an @${ALLOWED_DOMAIN} email address.`;
      invForm.querySelector(".formcard__foot")?.before(p);
      return;
    }
    setBusy(btn, true, "Creating link…");
    try {
      const res = await api<{ data?: InviteRow; acceptUrl?: string; error?: string }>("/users/invite", "POST", {
        email,
        full_name: String(fd.get("full_name") || "") || null,
        role: String(fd.get("role") || "admin"),
      });
      const out = document.getElementById("invite-result");
      if (res.status === 201 && res.body.acceptUrl && out) {
        const link = res.body.acceptUrl;
        out.innerHTML = `<div class="invitebox">
          <label for="invite-link">Invite link — copy and share it</label>
          <div class="invitebox__row"><input id="invite-link" readonly value="${esc(link)}"><button class="btn btn--sm" id="invite-copy" type="button"><svg width="16" height="16" aria-hidden="true"><use href="/icons.svg#copy"></use></svg>Copy</button><button class="btn btn--ghost btn--sm" id="invite-share" type="button"><svg width="16" height="16" aria-hidden="true"><use href="/icons.svg#share-2"></use></svg>Share</button></div>
          <p class="muted">This link is shown once. It expires on ${esc(res.body.data ? new Date(res.body.data.expires_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "")}.</p>
          <p class="muted" id="invite-copy-note" role="status"></p>
        </div>`;
        out.querySelector("input")?.addEventListener("click", (ev) => (ev.target as HTMLInputElement).select());
        const note = out.querySelector("#invite-copy-note");
        const copyBtn = out.querySelector<HTMLButtonElement>("#invite-copy");
        copyBtn?.addEventListener("click", async () => {
          const ok = await copyText(link);
          if (copyBtn) {
            copyBtn.innerHTML = `<svg width="16" height="16" aria-hidden="true"><use href="/icons.svg#${ok ? "check" : "alert-circle"}"></use></svg>${ok ? "Copied" : "Select & copy"}`;
          }
          if (note) note.textContent = ok ? "Link copied to clipboard." : "Clipboard unavailable — tap the link field and copy it manually.";
          const field = out.querySelector<HTMLInputElement>("#invite-link");
          if (!ok) field?.select();
        });
        out.querySelector<HTMLButtonElement>("#invite-share")?.addEventListener("click", async () => {
          const shareData = {
            title: "EI Admin invite",
            text: `You're invited to help run Engineering India RBU's admin app. Open this link and sign in with Google:`,
            url: link,
          };
          try {
            if (navigator.share) {
              await navigator.share(shareData);
              if (note) note.textContent = "Shared.";
            } else {
              const ok = await copyText(link);
              if (note) note.textContent = ok ? "Sharing is not available here, so the link was copied instead." : "Sharing is not available on this device.";
            }
          } catch (err) {
            if (!(err instanceof Error) || !/abort|cancel/i.test(err.message)) {
              if (note) note.textContent = "Could not open sharing. Copy the link instead.";
            }
          }
        });
        invForm.reset();
      } else if (out) {
        out.innerHTML = `<p class="msg msg--error" role="alert">${esc(res.body.error || "Could not create invite")}</p>`;
      }
    } catch {
      if (btn) setBusy(btn, false);
      const out = document.getElementById("invite-result");
      if (out) out.innerHTML = `<p class="msg msg--error" role="alert">Network error. Check your connection and try again.</p>`;
      return;
    }
    setBusy(btn, false);
  });
}
