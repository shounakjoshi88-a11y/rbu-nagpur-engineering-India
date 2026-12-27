import { wireImage } from "../features/images";
import { api } from "../lib/api";
import { flashHtml, setBusy, setFlash, viewEl } from "../lib/dom";
import { eventTimeframe, fmtEventDate, toLocalInputValue } from "../lib/format";
import { renderMain } from "../router";
import { state } from "../state";

export function renderSubmit() {
  const staff = state.profile && state.profile.role !== "user";
  let html = `<div class="pagehead"><span class="eyebrow">Submit</span><h1>New submission</h1><p class="muted">Send an event, team profile or candidate to the owner for approval.</p></div>${flashHtml()}`;
  if (!staff) {
    html += `<div class="card emptycard"><span class="emptycard__icon"><svg width="26" height="26" aria-hidden="true"><use href="/icons.svg#lock"></use></svg></span><h2>Admin access needed</h2><p>Your account does not have admin access yet.</p>
      <p class="muted">Ask the owner to grant you the admin role. Once granted, you can submit events,
      team profiles and candidate registrations — everything goes to the owner for approval before it appears on the website.</p></div>`;
    viewEl().innerHTML = html;
    return;
  }
  html += `
  <div class="types" role="group" aria-label="Submission type">
    <button type="button" data-type="event" aria-controls="form-event"><svg width="18" height="18" aria-hidden="true"><use href="/icons.svg#square-pen"></use></svg>Event</button>
    <button type="button" data-type="team" aria-controls="form-team"><svg width="18" height="18" aria-hidden="true"><use href="/icons.svg#users-round"></use></svg>Team profile</button>
    <button type="button" data-type="junior" aria-controls="form-junior"><svg width="18" height="18" aria-hidden="true"><use href="/icons.svg#circle-user-round"></use></svg>Candidate</button>
  </div>
  <form class="card formcard" id="form-event" novalidate>
    <div class="formcard__head"><h3>New event</h3><span class="hintpill">Goes live after owner approval</span></div>
    <div class="field"><label for="ev-title">Event title *</label><input id="ev-title" name="title" required maxlength="200" placeholder="e.g. Abhyudaya 2026"></div>
    <div class="field"><label class="checkrow switchrow" for="ev-past"><input type="checkbox" id="ev-past"><span>This is a past event <small>already happened — unlocks dates back to 2020</small></span></label></div>
    <div class="field"><label for="ev-date">Starts at *</label><input id="ev-date" name="starts_at" type="datetime-local" required min="2020-01-01T00:00"></div>
    <div class="field"><label for="ev-ends">Ends at (optional)</label><input id="ev-ends" name="ends_at" type="datetime-local" min="2020-01-01T00:00"></div>
    <p class="classify" id="ev-classify" aria-live="polite">Pick a start date so the event lands in the right section.</p>
    <div class="field"><label for="ev-venue">Venue</label><input id="ev-venue" name="venue" placeholder="e.g. RBU Auditorium"></div>
    <div class="field">
      <span class="field__label">Photo <small>optional · compressed on your device</small></span>
      <div class="dropzone" data-state="idle">
        <img id="ev-preview" alt="Event photo preview" hidden>
        <span class="dropzone__copy"><b>Add an event photo</b><small>Wide photos work best · JPEG, PNG or WebP · max 20 MB</small></span>
        <button class="btn btn--ghost btn--sm" type="button" data-pick>Choose photo</button>
        <input id="ev-file" class="visually-hidden" type="file" accept="image/*">
      </div>
      <span class="uploadnote" id="ev-size" role="status">No photo chosen yet.</span>
      <input id="ev-image" name="image_url" type="hidden">
      <input type="hidden" name="image_thumb_url" id="ev-thumb">
    </div>
    <div class="field"><label for="ev-desc">Description</label><textarea id="ev-desc" name="description" placeholder="What happened, who took part, what's next…"></textarea></div>
    <div class="formcard__foot"><button class="btn btn--lg" type="submit"><svg width="18" height="18" aria-hidden="true"><use href="/icons.svg#send"></use></svg>Submit for approval</button></div>
  </form>

  <form class="card formcard" id="form-team" hidden novalidate>
    <div class="formcard__head"><h3>New team profile</h3><span class="hintpill">Appears on the Team page once approved</span></div>
    <div class="field"><label for="tm-name">Full name *</label><input id="tm-name" name="name" required maxlength="200" placeholder="e.g. Varad Aranke"></div>
    <div class="field"><label for="tm-role">Role *</label><input id="tm-role" name="role_title" placeholder="Coordinator" required></div>
    <div class="field"><label for="tm-year">Year</label><input id="tm-year" name="year" placeholder="2nd Year"></div>
    <div class="field"><label for="tm-branch">Branch</label><input id="tm-branch" name="branch" placeholder="CSE"></div>
    <div class="field">
      <span class="field__label">Photo <small>optional · centre square crop · compressed on your device</small></span>
      <div class="dropzone dropzone--portrait" data-state="idle">
        <img id="tm-preview" alt="Team photo preview" hidden>
        <span class="dropzone__copy"><b>Add a portrait</b><small>Square crop is centred automatically · JPEG, PNG or WebP · max 20 MB</small></span>
        <button class="btn btn--ghost btn--sm" type="button" data-pick>Choose photo</button>
        <input id="tm-file" class="visually-hidden" type="file" accept="image/*">
      </div>
      <span class="uploadnote" id="tm-size" role="status">No photo chosen yet.</span>
      <input id="tm-photo" name="photo_url" type="hidden">
      <input type="hidden" name="photo_thumb_url" id="tm-thumb">
    </div>
    <div class="field"><label for="tm-email">Email</label><input id="tm-email" name="email" type="email" inputmode="email" autocapitalize="none" spellcheck="false" placeholder="name@example.com"></div>
    <div class="formcard__foot"><button class="btn btn--lg" type="submit"><svg width="18" height="18" aria-hidden="true"><use href="/icons.svg#send"></use></svg>Submit for approval</button></div>
  </form>

  <form class="card formcard" id="form-junior" hidden novalidate>
    <div class="formcard__head"><h3>Register a candidate</h3><span class="hintpill">Owner reviews, then drafts a team profile</span></div>
    <p class="muted formcard__lead">Registered candidates go to the owner. On approval, a draft team profile is created automatically.</p>
    <div class="field"><label for="jr-name">Full name *</label><input id="jr-name" name="full_name" required maxlength="200"></div>
    <div class="field"><label for="jr-email">Email *</label><input id="jr-email" name="email" type="email" inputmode="email" autocapitalize="none" spellcheck="false" required></div>
    <div class="field"><label for="jr-phone">Phone</label><input id="jr-phone" name="phone" type="tel" inputmode="tel" autocomplete="tel"></div>
    <div class="field"><label for="jr-college">College</label><input id="jr-college" name="college"></div>
    <div class="field"><label for="jr-year">Year</label><input id="jr-year" name="year" placeholder="1st Year"></div>
    <div class="field"><label for="jr-branch">Branch</label><input id="jr-branch" name="branch" placeholder="CSE"></div>
    <div class="field"><label for="jr-interests">Interests</label><textarea id="jr-interests" name="interests" placeholder="Domains, skills or committees they are interested in"></textarea></div>
    <div class="formcard__foot"><button class="btn btn--lg" type="submit"><svg width="18" height="18" aria-hidden="true"><use href="/icons.svg#send"></use></svg>Register candidate</button></div>
  </form>`;
  viewEl().innerHTML = html;

  // Keep form nodes mounted so switching types preserves unfinished work.
  const types = viewEl().querySelectorAll<HTMLButtonElement>(".types [data-type]");
  function selectType(type: string) {
    state.submissionType = type;
    types.forEach((button) => {
      const active = button.dataset.type === type;
      button.setAttribute("aria-pressed", String(active));
      document.getElementById(button.getAttribute("aria-controls")!)!.hidden = !active;
    });
  }
  types.forEach((button) => {
    button.addEventListener("click", () => selectType(button.dataset.type!));
  });
  selectType(state.submissionType);

  const formError = (form: HTMLFormElement, message: string) => {
    let el = form.querySelector<HTMLElement>(".form-alert");
    if (!el) {
      el = document.createElement("p");
      el.className = "msg msg--error form-alert";
      el.setAttribute("role", "alert");
      form.querySelector(".formcard__foot")?.before(el);
    }
    el.textContent = message;
    el.scrollIntoView({ block: "nearest", behavior: "smooth" });
  };

  const bind = (id: string, busyLabel: string, fn: (fd: FormData) => Promise<void>, gate?: () => boolean) => {
    const form = document.getElementById(id) as HTMLFormElement | null;
    if (!form) return;
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      form.querySelector(".form-alert")?.remove();
      const btn = form.querySelector<HTMLButtonElement>('button[type="submit"]');
      if (gate?.()) {
        formError(form, "Your photo is still being compressed and uploaded. Give it a moment, then submit.");
        return;
      }
      if (!form.reportValidity()) return;
      if (btn?.disabled) return;
      setBusy(btn, true, busyLabel);
      try {
        await fn(new FormData(form));
        setFlash("ok", "Sent to the owner for approval.");
        form.reset();
        renderMain();
      } catch (err) {
        setBusy(btn, false);
        formError(form, err instanceof Error ? err.message : "Something went wrong");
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

  const evImage = wireImage("ev-file", "ev-image", "ev-thumb", "ev-preview", "ev-size", "events");
  const tmImage = wireImage("tm-file", "tm-photo", "tm-thumb", "tm-preview", "tm-size", "team");

  bind("form-event", "Sending event…", async (fd) => {
    const body = clean(fd);
    if (!body.title) throw new Error("Give the event a title.");
    if (!body.starts_at) throw new Error("Pick the date and time the event starts.");
    body.starts_at = new Date(body.starts_at as string).toISOString();
    if (body.ends_at) {
      body.ends_at = new Date(body.ends_at as string).toISOString();
      if (new Date(body.ends_at as string) < new Date(body.starts_at as string)) {
        throw new Error("The end time cannot be before the start time.");
      }
    }
    const pastToggleEl = document.getElementById("ev-past") as HTMLInputElement | null;
    if (!pastToggleEl?.checked && new Date(body.starts_at as string) < new Date()) {
      throw new Error("That start date is in the past. Turn on 'This is a past event' if this event already happened.");
    }
    // One request creates the row, submits it, queues owner approval and
    // notifies the owners. The backend compensates if the approval insert fails.
    const r = await api<{ data?: { id: string }; error?: string }>("/events", "POST", { ...body, submit: true });
    if (r.status !== 201 || !r.body.data) throw new Error(r.body.error || "Could not create event");
    setFlash("ok", "Event created and sent to the owner for approval.");
  }, () => evImage.busy());

  bind("form-team", "Sending profile…", async (fd) => {
    const body = clean(fd);
    if (!body.name) throw new Error("Enter the team member's name.");
    if (!body.role_title) throw new Error("Enter their role.");
    body.sort_order = 100;
    const r = await api<{ data?: { id: string }; error?: string }>("/team-members", "POST", { ...body, submit: true });
    if (r.status !== 201 || !r.body.data) throw new Error(r.body.error || "Could not create profile");
    setFlash("ok", "Team profile created and sent to the owner for approval.");
  }, () => tmImage.busy());

  bind("form-junior", "Registering…", async (fd) => {
    const body = clean(fd);
    if (!body.full_name) throw new Error("Enter the candidate's full name.");
    if (!body.email) throw new Error("Enter the candidate's email.");
    const r = await api<{ error?: string }>("/juniors", "POST", body);
    if (r.status !== 201) throw new Error(r.body.error || "Could not register candidate");
    setFlash("ok", "Candidate registered and sent to the owner.");
  });

  // Dynamic date range + live Upcoming/Past preview for the event form.
  const dateInput = document.getElementById("ev-date") as HTMLInputElement | null;
  const endsInput = document.getElementById("ev-ends") as HTMLInputElement | null;
  const classifyEl = document.getElementById("ev-classify");
  const maxDate = toLocalInputValue(new Date(Date.now() + 5 * 365.25 * 864e5).toISOString());
  if (dateInput) dateInput.max = maxDate;
  if (endsInput) endsInput.max = maxDate;
  const updateClassify = () => {
    if (!dateInput || !classifyEl) return;
    const v = dateInput.value;
    if (!v) {
      classifyEl.textContent = "Pick a start date so the event lands in the right section.";
      classifyEl.dataset.mode = "";
      return;
    }
    const iso = new Date(v).toISOString();
    const mode = eventTimeframe(iso);
    classifyEl.textContent = `This will appear under ${mode} events (${fmtEventDate(iso)}).`;
    classifyEl.dataset.mode = mode;
  };
  dateInput?.addEventListener("input", updateClassify);
  // Past-date gate: with the toggle off the picker cannot select past dates
  // (min = now); turning it on unlocks past dates back to 2020 for events
  // that already happened or had a wrong year/month entered before.
  const pastToggle = document.getElementById("ev-past") as HTMLInputElement | null;
  const applyPastMode = () => {
    const past = !!pastToggle?.checked;
    const minVal = past ? "2020-01-01T00:00" : toLocalInputValue(new Date().toISOString());
    if (dateInput) {
      dateInput.min = minVal;
      if (dateInput.value && dateInput.value < minVal) dateInput.value = "";
    }
    if (endsInput) {
      endsInput.min = minVal;
      if (endsInput.value && endsInput.value < minVal) endsInput.value = "";
    }
    updateClassify();
  };
  pastToggle?.addEventListener("change", applyPastMode);
  applyPastMode();
}
