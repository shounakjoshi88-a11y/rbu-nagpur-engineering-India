import { createClient, type Session } from "@supabase/supabase-js";

const SUPABASE_URL =
  import.meta.env.VITE_SUPABASE_URL || "https://oyqaczokmcryycxbwjia.supabase.co";
const SUPABASE_ANON_KEY =
  import.meta.env.VITE_SUPABASE_ANON_KEY || "sb_publishable_al6WwRy2wRa0xSJlP_Sjuw_yCVrR4yd";
const API_URL = (import.meta.env.VITE_API_URL || "http://127.0.0.1:3100").replace(/\/$/, "");

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

interface Profile {
  id: string;
  email: string;
  full_name: string | null;
  role: "owner" | "admin" | "user";
}

let session: Session | null = null;
let profile: Profile | null = null;
let tab: "submit" | "mine" | "approvals" | "users" | "audit" = "submit";
let flash: { kind: "ok" | "err"; text: string } | null = null;

const app = document.getElementById("app")!;
const topActions = document.getElementById("top-actions")!;

function viewEl(): HTMLElement {
  return document.getElementById("tab-body") || app;
}

function esc(s: unknown): string {
  return String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string
  );
}

async function api<T>(path: string, method = "GET", body?: unknown): Promise<{ status: number; body: T }> {
  if (!session) throw new Error("Not signed in");
  const r = await fetch(`${API_URL}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${session.access_token}`,
      "Content-Type": "application/json",
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch { parsed = { error: text }; }
  return { status: r.status, body: parsed as T };
}

function setFlash(kind: "ok" | "err", text: string) {
  flash = { kind, text };
}

function flashHtml(): string {
  if (!flash) return "";
  return `<div class="msg${flash.kind === "err" ? " msg--error" : ""}" role="status">${esc(flash.text)}</div>`;
}

function chip(status: string): string {
  return `<span class="chip chip--${esc(status)}">${esc(status)}</span>`;
}

function renderTop() {
  if (!session || !profile) {
    topActions.innerHTML = "";
    return;
  }
  topActions.innerHTML = `
    <span class="muted">${esc(profile.email)}</span>
    <span class="rolebadge">${esc(profile.role)}</span>
    <button class="btn btn--ghost btn--sm" id="logout-btn" type="button">Log out</button>`;
  document.getElementById("logout-btn")?.addEventListener("click", async () => {
    await supabase.auth.signOut();
  });
}

/* ---------------- login ---------------- */

function renderLogin() {
  renderTop();
  viewEl().innerHTML = `
    <div class="login">
      <h1>Admin sign in</h1>
      ${flashHtml()}
      <p class="muted">Sign in with the account the owner created for you.</p>
      <form id="login-form">
        <div class="field"><label for="li-email">Email address</label>
          <input id="li-email" name="email" type="email" inputmode="email" autocomplete="email" autocapitalize="none" spellcheck="false" required></div>
        <div class="field"><label for="li-pass">Password</label>
          <input id="li-pass" name="password" type="password" autocomplete="current-password" required></div>
        <button class="btn" type="submit" style="width:100%">Sign in</button>
      </form>
    </div>`;
  document.getElementById("login-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target as HTMLFormElement);
    const { error } = await supabase.auth.signInWithPassword({
      email: String(fd.get("email") || ""),
      password: String(fd.get("password") || ""),
    });
    if (error) {
      setFlash("err", error.message);
      renderLogin();
    }
  });
}

/* ---------------- submit tab ---------------- */

function renderSubmit() {
  const staff = profile && profile.role !== "user";
  let html = `<h1>Send something new</h1>${flashHtml()}`;
  if (!staff) {
    html += `<div class="card"><p>Your account does not have admin access yet.</p>
      <p class="muted">Ask the owner to grant you the admin role. Once granted, you can submit events,
      team profiles and candidate registrations — everything goes to the owner for approval before it appears on the website.</p></div>`;
    viewEl().innerHTML = html;
    return;
  }
  html += `
  <form class="card" id="form-event">
    <h3>New event</h3>
    <div class="field"><label for="ev-title">Event title *</label><input id="ev-title" name="title" required></div>
    <div class="field"><label for="ev-date">Starts at</label><input id="ev-date" name="starts_at" type="datetime-local"></div>
    <div class="field"><label for="ev-venue">Venue</label><input id="ev-venue" name="venue"></div>
    <div class="field"><label for="ev-image">Image URL</label><input id="ev-image" name="image_url" type="url" placeholder="https://…"></div>
    <div class="field"><label for="ev-desc">Description</label><textarea id="ev-desc" name="description"></textarea></div>
    <button class="btn" type="submit">Create &amp; submit for approval</button>
  </form>

  <form class="card" id="form-team">
    <h3>New team profile</h3>
    <div class="field"><label for="tm-name">Full name *</label><input id="tm-name" name="name" required></div>
    <div class="field"><label for="tm-role">Role *</label><input id="tm-role" name="role_title" placeholder="Coordinator" required></div>
    <div class="field"><label for="tm-year">Year</label><input id="tm-year" name="year" placeholder="2nd Year"></div>
    <div class="field"><label for="tm-branch">Branch</label><input id="tm-branch" name="branch" placeholder="CSE"></div>
    <div class="field"><label for="tm-photo">Photo URL</label><input id="tm-photo" name="photo_url" type="url" placeholder="https://…"></div>
    <div class="field"><label for="tm-email">Email</label><input id="tm-email" name="email" type="email" inputmode="email" autocapitalize="none" spellcheck="false"></div>
    <button class="btn" type="submit">Create &amp; submit for approval</button>
  </form>

  <form class="card" id="form-junior">
    <h3>Register a candidate (junior)</h3>
    <p class="muted">Registered candidates go to the owner. On approval, a draft team profile is created automatically.</p>
    <div class="field"><label for="jr-name">Full name *</label><input id="jr-name" name="full_name" required></div>
    <div class="field"><label for="jr-email">Email *</label><input id="jr-email" name="email" type="email" inputmode="email" autocapitalize="none" spellcheck="false" required></div>
    <div class="field"><label for="jr-phone">Phone</label><input id="jr-phone" name="phone" type="tel" inputmode="tel" autocomplete="tel"></div>
    <div class="field"><label for="jr-college">College</label><input id="jr-college" name="college"></div>
    <div class="field"><label for="jr-year">Year</label><input id="jr-year" name="year" placeholder="1st Year"></div>
    <div class="field"><label for="jr-branch">Branch</label><input id="jr-branch" name="branch" placeholder="CSE"></div>
    <div class="field"><label for="jr-interests">Interests</label><textarea id="jr-interests" name="interests"></textarea></div>
    <button class="btn" type="submit">Register candidate</button>
  </form>`;
  viewEl().innerHTML = html;

  const bind = (id: string, fn: (fd: FormData) => Promise<void>) => {
    document.getElementById(id)?.addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        await fn(new FormData(e.target as HTMLFormElement));
        (e.target as HTMLFormElement).reset();
      } catch (err) {
        setFlash("err", err instanceof Error ? err.message : "Something went wrong");
        renderMain();
      }
    });
  };
  const clean = (fd: FormData, skip: string[] = []) => {
    const out: Record<string, unknown> = {};
    fd.forEach((v, k) => {
      if (skip.includes(k)) return;
      const s = String(v).trim();
      out[k] = s === "" ? null : s;
    });
    return out;
  };

  bind("form-event", async (fd) => {
    const body = clean(fd);
    if (body.starts_at) body.starts_at = new Date(body.starts_at as string).toISOString();
    const r = await api<{ data?: { id: string }; error?: string }>("/events", "POST", body);
    if (r.status !== 201 || !r.body.data) throw new Error(r.body.error || "Could not create event");
    const s = await api(`/events/${r.body.data.id}/submit`, "POST", {});
    if (s.status !== 201 && s.status !== 200) throw new Error("Event saved as draft, but submitting failed");
    setFlash("ok", "Event created and sent to the owner for approval.");
    renderMain();
  });
  bind("form-team", async (fd) => {
    const body = clean(fd);
    body.sort_order = 100;
    const r = await api<{ data?: { id: string }; error?: string }>("/team-members", "POST", body);
    if (r.status !== 201 || !r.body.data) throw new Error(r.body.error || "Could not create profile");
    const s = await api(`/team-members/${r.body.data.id}/submit`, "POST", {});
    if (s.status !== 201 && s.status !== 200) throw new Error("Profile saved as draft, but submitting failed");
    setFlash("ok", "Team profile created and sent to the owner for approval.");
    renderMain();
  });
  bind("form-junior", async (fd) => {
    const body = clean(fd);
    const r = await api<{ error?: string }>("/juniors", "POST", body);
    if (r.status !== 201) throw new Error(r.body.error || "Could not register candidate");
    setFlash("ok", "Candidate registered and sent to the owner.");
    renderMain();
  });
}

/* ---------------- my submissions ---------------- */

interface SubItem { id: string; status: string; [k: string]: unknown }

async function renderMine() {
  viewEl().innerHTML = `<h1>My submissions</h1>${flashHtml()}<p class="muted">Loading…</p>`;
  const [events, team, juniors] = await Promise.all([
    api<{ data: SubItem[] }>("/events?mine=1"),
    api<{ data: SubItem[] }>("/team-members?mine=1"),
    api<{ data: SubItem[] }>("/juniors?mine=1"),
  ]);
  const section = (title: string, rows: SubItem[] | undefined, label: (r: SubItem) => string) => `
    <h2>${title}</h2><div class="card">
    ${rows && rows.length ? rows.map((r) => `<div class="rowitem"><b>${esc(label(r))}</b>${chip(r.status)}</div>`).join("") : '<p class="muted">Nothing here yet.</p>'}
    </div>`;
  viewEl().innerHTML = `<h1>My submissions</h1>${flashHtml()}
    ${section("Events", events.body.data, (r) => String(r.title || "Untitled event"))}
    ${section("Team profiles", team.body.data, (r) => String(r.name || "Unnamed"))}
    ${section("Candidates", juniors.body.data, (r) => `${String(r.full_name || "")} — ${String(r.email || "")}`)}`;
}

/* ---------------- owner tabs ---------------- */

interface ApprovalRow {
  id: string;
  subject_type: string;
  subject_id: string;
  subject_title: string | null;
  comment: string | null;
  submitter?: { email?: string; full_name?: string | null } | null;
}

async function renderApprovals() {
  viewEl().innerHTML = `<h1>Approval queue</h1>${flashHtml()}<p class="muted">Loading…</p>`;
  const r = await api<{ data: ApprovalRow[] }>("/approvals?decision=pending");
  const rows = r.body.data || [];
  viewEl().innerHTML = `<h1>Approval queue</h1>${flashHtml()}
    ${rows.length ? `<div class="card">${rows.map((a) => `
      <div class="rowitem" data-appr="${esc(a.id)}">
        <b>${esc(a.subject_title || a.subject_id)}</b>
        <span class="muted">${esc(a.subject_type)} · submitted by ${esc(a.submitter?.email || "unknown")}</span>
        <div class="field" style="margin-top:12px"><label>Comment (optional)</label>
          <input name="comment" placeholder="Note for the submitter"></div>
        <div class="btnrow">
          <button class="btn btn--sm" data-decide="approved" type="button">Approve &amp; publish</button>
          <button class="btn btn--ghost btn--sm" data-decide="rejected" type="button">Reject</button>
        </div>
      </div>`).join("")}</div>` : '<div class="card"><p>Nothing waiting for approval.</p></div>'}`;
  viewEl().querySelectorAll("[data-appr]").forEach((el) => {
    el.querySelectorAll<HTMLButtonElement>("[data-decide]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = el.getAttribute("data-appr")!;
        const comment = el.querySelector<HTMLInputElement>('input[name="comment"]')?.value || "";
        const decision = btn.getAttribute("data-decide");
        const res = await api<{ error?: string }>(`/approvals/${id}/decide`, "POST", { decision, comment });
        if (res.status === 200) {
          setFlash("ok", decision === "approved" ? "Approved and published." : "Rejected.");
        } else {
          setFlash("err", res.body.error || "Decision failed");
        }
        renderMain();
      });
    });
  });
}

async function renderUsers() {
  viewEl().innerHTML = `<h1>Accounts</h1>${flashHtml()}<p class="muted">Loading…</p>`;
  const r = await api<{ data: Profile[] }>("/users");
  const rows = r.body.data || [];
  viewEl().innerHTML = `<h1>Accounts</h1>${flashHtml()}
    <div class="card" style="overflow-x:auto"><table>
      <thead><tr><th>Name</th><th>Email</th><th>Role</th><th></th></tr></thead>
      <tbody>${rows.map((u) => `
        <tr data-user="${esc(u.id)}">
          <td>${esc(u.full_name || "—")}</td>
          <td>${esc(u.email)}</td>
          <td><select name="role" aria-label="Role for ${esc(u.email)}">
            ${["owner", "admin", "user"].map((role) => `<option value="${role}"${u.role === role ? " selected" : ""}>${role}</option>`).join("")}
          </select></td>
          <td><button class="btn btn--sm" type="button" data-save>Save</button></td>
        </tr>`).join("")}</tbody>
    </table></div>`;
  viewEl().querySelectorAll("[data-user]").forEach((tr) => {
    tr.querySelector("[data-save]")?.addEventListener("click", async () => {
      const id = tr.getAttribute("data-user")!;
      const role = tr.querySelector<HTMLSelectElement>('select[name="role"]')?.value;
      const res = await api<{ error?: string }>(`/users/${id}/role`, "PATCH", { role });
      if (res.status === 200) setFlash("ok", "Role updated.");
      else setFlash("err", res.body.error || "Update failed");
      renderMain();
    });
  });
}

interface AuditRow { id: string; created_at: string; actor_email: string | null; action: string; subject_type: string | null }

async function renderAudit() {
  viewEl().innerHTML = `<h1>Audit log</h1>${flashHtml()}<p class="muted">Loading…</p>`;
  const r = await api<{ data: AuditRow[] }>("/audit-logs?limit=100");
  const rows = r.body.data || [];
  viewEl().innerHTML = `<h1>Audit log</h1>${flashHtml()}
    <div class="card" style="overflow-x:auto"><table>
      <thead><tr><th>Time</th><th>Actor</th><th>Action</th><th>Subject</th></tr></thead>
      <tbody>${rows.map((a) => `<tr>
        <td>${esc(new Date(a.created_at).toLocaleString("en-IN"))}</td>
        <td>${esc(a.actor_email || "—")}</td>
        <td>${esc(a.action)}</td>
        <td>${esc(a.subject_type || "—")}</td>
      </tr>`).join("") || '<tr><td colspan="4">No activity yet.</td></tr>'}</tbody>
    </table></div>`;
}

/* ---------------- shell ---------------- */

async function renderMain() {
  renderTop();
  if (!session) { renderLogin(); return; }
  if (!profile) {
    const r = await api<{ data: Profile }>("/me");
    if (r.status !== 200) {
      setFlash("err", "Could not load your profile. Ask the owner to check your account.");
      viewEl().innerHTML = `<h1>Admin panel</h1>${flashHtml()}`;
      return;
    }
    profile = r.body.data;
    renderTop();
  }
  const isOwner = profile.role === "owner";
  const tabs: Array<{ id: typeof tab; label: string }> = [
    { id: "submit", label: "Submit new" },
    { id: "mine", label: "My submissions" },
    ...(isOwner ? [
      { id: "approvals" as const, label: "Approvals" },
      { id: "users" as const, label: "Accounts" },
      { id: "audit" as const, label: "Audit log" },
    ] : []),
  ];
  if (!tabs.some((t) => t.id === tab)) tab = "submit";

  const shell = `<div class="tabs" role="tablist">
    ${tabs.map((t) => `<button class="tab" role="tab" data-tab="${t.id}" aria-selected="${tab === t.id}" type="button">${t.label}</button>`).join("")}
    </div><div id="tab-body"></div>`;

  app.innerHTML = shell;
  await renderTab();
  app.querySelectorAll("[data-tab]").forEach((el) => {
    el.addEventListener("click", () => {
      tab = el.getAttribute("data-tab") as typeof tab;
      flash = null;
      void renderMain();
    });
  });
}

async function renderTab() {
  if (tab === "submit") renderSubmit();
  else if (tab === "mine") await renderMine();
  else if (tab === "approvals") await renderApprovals();
  else if (tab === "users") await renderUsers();
  else if (tab === "audit") await renderAudit();
}

async function init() {
  const { data } = await supabase.auth.getSession();
  session = data.session;
  supabase.auth.onAuthStateChange((_event, s) => {
    session = s;
    profile = null;
    flash = null;
    void renderMain();
  });
  await renderMain();
}

void init();
