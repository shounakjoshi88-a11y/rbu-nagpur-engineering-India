import { api } from "../lib/api";
import { esc, flashHtml, viewEl } from "../lib/dom";
import { state } from "../state";
import type { AuditRow } from "../types";

export async function renderAudit(token: number) {
  viewEl().innerHTML = `<div class="pagehead"><span class="eyebrow">Owner</span><h1>Audit log</h1></div>${flashHtml()}<div class="skeleton-list" aria-label="Loading audit log"><span></span><span></span><span></span></div>`;
  const r = await api<{ data: AuditRow[] }>("/audit-logs?limit=100");
  if (token !== state.tabRender) return;
  const rows = r.body.data || [];
  viewEl().innerHTML = `<div class="pagehead"><span class="eyebrow">Owner</span><h1>Audit log</h1><p class="muted">The latest 100 actions across submissions, approvals and accounts.</p></div>${flashHtml()}
    <div class="card tablecard"><table>
      <thead><tr><th>Time</th><th>Actor</th><th>Action</th><th>Subject</th></tr></thead>
      <tbody>${rows.map((a) => `<tr>
        <td data-label="Time">${esc(new Date(a.created_at).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }))}</td>
        <td data-label="Actor">${esc(a.actor_email || "—")}</td>
        <td data-label="Action"><span class="actionpill">${esc(a.action)}</span></td>
        <td data-label="Subject">${esc(a.subject_type || "—")}</td>
      </tr>`).join("") || '<tr><td colspan="4">No activity yet.</td></tr>'}</tbody>
    </table></div>`;
}
