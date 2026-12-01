import { requireRole } from "@/lib/auth";
import { db, schema } from "@/db";
import { asc } from "drizzle-orm";
import { lastSync } from "@/lib/metrics";
import { getSettings } from "@/lib/settings";
import { integrationStatus, env, TZ } from "@/lib/env";
import { ROLES, ROLE_LABELS } from "@/lib/roles";
import { JOBS } from "@/jobs";
import { PageHead } from "@/components/PageHead";
import { runJobAction, saveSettingsAction, saveAgentAction, createUserAction, updateUserAction } from "./actions";

export default async function SettingsPage() {
  const me = await requireRole("head");
  const [runs, settings, agents, users] = await Promise.all([
    lastSync(), getSettings(),
    db.select().from(schema.agents).orderBy(asc(schema.agents.name)),
    db.select().from(schema.users).orderBy(asc(schema.users.name)),
  ]);
  const st = integrationStatus();
  const app = (env("APP_URL") ?? "http://localhost:3000").replace(/\/$/, "");
  const key = env("CRON_SECRET") ? "?key=<CRON_SECRET>" : "";
  const tz = TZ();

  const integrations: [string, boolean, string][] = [
    ["Bitrix24 sync", st.bitrix, "BITRIX_WEBHOOK_URL"],
    ["Bitrix24 live events", st.bitrixEvents, "BITRIX_OUTBOUND_TOKEN"],
    ["Meta ad spend", st.meta, "META_ACCESS_TOKEN, META_AD_ACCOUNT_ID"],
    ["Meta Lead Ads webhook", st.metaLeads, "META_APP_SECRET, META_VERIFY_TOKEN"],
    ["Facebook / Instagram stats", st.metaSocial, "META_PAGE_ID, META_IG_USER_ID"],
    ["LinkedIn ads", st.linkedin, "LINKEDIN_ACCESS_TOKEN, LINKEDIN_AD_ACCOUNT_ID"],
    ["AI receptionist", st.voice, "RETELL_API_KEY"],
    ["WhatsApp (Gupshup)", st.whatsapp, "GUPSHUP_API_KEY, GUPSHUP_SOURCE_NUMBER"],
    ["WhatsApp AI replies", st.whatsappAi, "WHATSAPP_AI_ENABLED, ANTHROPIC_API_KEY"],
    ["Alert emails", st.email, "RESEND_API_KEY, ALERT_EMAILS"],
  ];

  return (
    <>
      <PageHead title="Settings" sub="Connections, sync jobs, alert rules, agents and who can sign in" period={false} />
      <p className="tk-note" style={{ marginTop: -8 }}><a className="tk-link" href="/settings/brand">Brand profile for Content Studio →</a></p>

      <section className="tk-section tk-grid tk-2">
        <div className="tk-panel">
          <h3>Connections <small>set in .env.local / Vercel</small></h3>
          <div className="tk-table-wrap"><table className="tk-table">
            <tbody>
              {integrations.map(([label, ok, vars]) => (
                <tr key={label}>
                  <td><span className="tk-chip" style={{ ["--c" as string]: ok ? "var(--good)" : "var(--faint)" }}>{ok ? "Connected" : "Not set"}</span></td>
                  <td>{label}</td>
                  <td className="dim" style={{ fontFamily: "var(--mono)", fontSize: 11 }}>{vars}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        </div>
        <div className="tk-panel">
          <h3>Webhook addresses <small>paste these into each service</small></h3>
          {[
            ["Bitrix24 outbound webhook", `${app}/api/webhooks/bitrix`],
            ["Meta Lead Ads (callback URL)", `${app}/api/webhooks/meta`],
            ["AI receptionist call events", `${app}/api/webhooks/voice${key}`],
            ["AI receptionist tools", `${app}/api/voice/tools/<tool>${key}`],
            ["Gupshup inbound WhatsApp", `${app}/api/webhooks/whatsapp${key}`],
          ].map(([l, u]) => (
            <div key={l} style={{ marginBottom: 10 }}>
              <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 4 }}>{l}</div>
              <code className="tk-code">{u}</code>
            </div>
          ))}
          <p className="tk-note">Replace &lt;CRON_SECRET&gt; with the value from your environment. Localhost addresses only work through a Cloudflare tunnel.</p>
        </div>
      </section>

      <section className="tk-section">
        <h2>Sync jobs <small>run automatically on Vercel (vercel.json); run them by hand here</small></h2>
        <div className="tk-panel tk-table-wrap">
          <table className="tk-table">
            <thead><tr><th>Job</th><th>Last run</th><th>Status</th><th>Result</th><th /></tr></thead>
            <tbody>
              {(Object.keys(JOBS) as (keyof typeof JOBS)[]).map((k) => {
                const r = runs.find((x) => x.job === k.replace("-full", ""));
                return (
                  <tr key={k}>
                    <td>{JOBS[k].label}</td>
                    <td className="dim">{r && !k.endsWith("-full") ? new Date(r.started_at).toLocaleString("en-GB", { timeZone: tz, dateStyle: "short", timeStyle: "short" }) : "—"}</td>
                    <td>{r && !k.endsWith("-full") ? <span className="tk-chip" style={{ ["--c" as string]: r.status === "ok" ? "var(--good)" : r.status === "error" ? "var(--bad)" : "var(--faint)" }}>{r.status}</span> : "—"}</td>
                    <td className="dim" style={{ maxWidth: 420 }}>{r && !k.endsWith("-full") ? r.message : ""}</td>
                    <td className="r"><form action={runJobAction}><input type="hidden" name="job" value={k} /><button className="tk-btn ghost small">Run now</button></form></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="tk-section">
        <h2>Targets &amp; alert rules</h2>
        <form action={saveSettingsAction} className="tk-panel" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div className="tk-form-row">
            <Field label="Alert if not called within (min)" name="followupMinutes" v={settings.followupMinutes} />
            <Field label="Escalate to Sales Head after (min)" name="escalateMinutes" v={settings.escalateMinutes} />
            <Field label="Speed-to-lead target (min)" name="speedTargetMin" v={settings.speedTargetMin} />
            <Field label="Silent channel alert after (hours)" name="silentSourceHours" v={settings.silentSourceHours} />
          </div>
          <div className="tk-form-row">
            <Field label="Meta daily budget (AED)" name="budgetMeta" v={settings.dailyBudgetAed.meta} />
            <Field label="LinkedIn daily budget (AED)" name="budgetLinkedin" v={settings.dailyBudgetAed.linkedin} />
            <Field label="Overspend alert above budget (%)" name="overspendPct" v={settings.overspendPct} />
            <Field label="Cost-per-lead spike alert (%)" name="cplSpikePct" v={settings.cplSpikePct} />
          </div>
          <div className="tk-form-row">
            <Field label={`Business hours start (${tz})`} name="hoursStart" v={settings.businessHours.start} />
            <Field label="Business hours end" name="hoursEnd" v={settings.businessHours.end} />
            <span /><div><button className="tk-btn" type="submit">Save rules</button></div>
          </div>
        </form>
      </section>

      <section className="tk-section">
        <h2>Agents <small>copied from Bitrix24 users · choose each salesperson’s team</small></h2>
        <div className="tk-panel tk-table-wrap">
          <table className="tk-table">
            <thead><tr><th>Name</th><th>Bitrix24 ID</th><th colSpan={4}>Team · team head · active</th></tr></thead>
            <tbody>
              {agents.map((a) => (
                <tr key={a.id}>
                  <td>{a.name}<div className="tk-note" style={{ margin: 0 }}>{a.email}</div></td>
                  <td className="dim">{a.bitrixUserId}</td>
                  <td colSpan={4}>
                    <form action={saveAgentAction} style={{ display: "grid", gridTemplateColumns: "minmax(140px,1fr) 80px 70px auto", gap: 10, alignItems: "center" }}>
                      <input type="hidden" name="id" value={a.id} />
                      <select className="tk-select" name="team" defaultValue={a.team ?? ""}>
                        <option value="">Not in sales</option><option value="properties">Properties</option><option value="spain">Spain Business</option>
                      </select>
                      <input type="checkbox" name="isHead" defaultChecked={a.isHead} aria-label="Team head" />
                      <input type="checkbox" name="active" defaultChecked={a.active} aria-label="Active" />
                      <button className="tk-btn ghost small">Save</button>
                    </form>
                  </td>
                </tr>
              ))}
              {!agents.length && <tr><td colSpan={6} className="dim">No agents yet. Run the Bitrix24 sync above to copy your Bitrix24 users here.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section className="tk-section">
        <h2>Who can sign in</h2>
        <div className="tk-panel tk-table-wrap">
          <table className="tk-table">
            <thead><tr><th>Person</th><th>Role · team · new password · active</th></tr></thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td>{u.name}<div className="tk-note" style={{ margin: 0 }}>{u.email}{u.id === me.uid ? " · you" : ""}</div></td>
                  <td>
                    <form action={updateUserAction} style={{ display: "grid", gridTemplateColumns: "minmax(150px,1fr) minmax(120px,1fr) minmax(140px,1fr) 30px auto", gap: 8, alignItems: "center" }}>
                      <input type="hidden" name="id" value={u.id} />
                      <RoleSelect v={u.role} />
                      <TeamSelect v={u.team} />
                      <input className="tk-input" name="password" type="password" placeholder="New password (optional)" minLength={8} autoComplete="new-password" />
                      <input type="checkbox" name="active" defaultChecked={u.active} aria-label="Active" />
                      <button className="tk-btn ghost small">Save</button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <h3 style={{ marginTop: 20 }}>Add a person</h3>
          <form action={createUserAction} className="tk-form-row">
            <label className="tk-field">Name<input className="tk-input" name="name" required /></label>
            <label className="tk-field">Email<input className="tk-input" name="email" type="email" required /></label>
            <label className="tk-field">Password (8+ characters)<input className="tk-input" name="password" type="password" minLength={8} required autoComplete="new-password" /></label>
            <label className="tk-field">Role<RoleSelect v="sales_head" /></label>
            <label className="tk-field">Team (team heads)<TeamSelect v={null} /></label>
            <div><button className="tk-btn" type="submit">Add</button></div>
          </form>
        </div>
      </section>
    </>
  );
}

function Field({ label, name, v }: { label: string; name: string; v: number }) {
  return <label className="tk-field">{label}<input className="tk-input" type="number" name={name} defaultValue={v} min={0} /></label>;
}
function RoleSelect({ v }: { v: string }) {
  return <select className="tk-select" name="role" defaultValue={v}>{ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}</select>;
}
function TeamSelect({ v }: { v: string | null }) {
  return <select className="tk-select" name="team" defaultValue={v ?? ""}><option value="">No team</option><option value="properties">Properties</option><option value="spain">Spain Business</option></select>;
}
