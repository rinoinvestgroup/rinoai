import { desc } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRole } from "@/lib/auth";
import { serviceStatus, TZ } from "@/lib/env";
import { JOBS } from "@/jobs";
import { PageHead } from "@/components/PageHead";
import { runJobAction } from "./actions";

export default async function SettingsPage() {
  const me = await requireRole("admin", "approver");
  const runs = await db.select().from(schema.syncRuns).orderBy(desc(schema.syncRuns.startedAt)).limit(50);
  const st = serviceStatus();
  const tz = TZ();
  const admin = me.role === "admin";

  const links: [string, string, string, boolean][] = [
    ["/settings/brand", "Brand", "Voice, priorities, pillars, posting frequency, hashtags, CTAs, regulatory notes, Dubai permit, past posts", true],
    ["/settings/ai", "AI", "Which AI writes captions and ideas, test it, cost this month", true],
    ["/settings/canva", "Canva", "Fill Rino's Canva brand templates, test them, credits this month", true],
    ["/settings/accounts", "Accounts", "Connect Instagram, Facebook, LinkedIn, YouTube and TikTok", admin],
    ["/settings/users", "Users", "Who can sign in: admin, approver, editor", admin],
  ];
  const services: [string, boolean, string][] = [
    ["AI (captions, ideas) · templates until set", st.ai, "ANTHROPIC_API_KEY, GEMINI_API_KEY (or OPENROUTER)"],
    ["Canva templates (optional)", !!process.env.CANVA_CLIENT_ID && !!process.env.CANVA_CLIENT_SECRET, "CANVA_CLIENT_ID, CANVA_CLIENT_SECRET, CANVA_APP_TYPE=service"],
    ["Publishing (Upload-Post)", st.publishing, "UPLOAD_POST_API_KEY"],
    ["Notifications (Bitrix24)", st.notify, "BITRIX_WEBHOOK_URL, ALERT_BITRIX_USER_IDS (optional)"],
    ["Listings (rino_be)", st.listings, "RINO_BE_API_URL"],
    ["Online media storage (Vercel Blob)", st.blob, "BLOB_READ_WRITE_TOKEN (local folder until set)"],
  ];

  return (
    <>
      <PageHead title="Settings" sub="Brand, connected accounts, users and background jobs" />

      <section className="tk-section tk-grid tk-2">
        {links.filter((l) => l[3]).map(([href, title, sub]) => (
          <a key={href} href={href} className="tk-panel tk-card-link">
            <h3>{title} →</h3>
            <p className="tk-note" style={{ margin: 0 }}>{sub}</p>
          </a>
        ))}
      </section>

      <section className="tk-section tk-grid tk-2">
        <div className="tk-panel">
          <h3>Services <small>keys live in .env.local / Vercel, never shown here</small></h3>
          <div className="tk-table-wrap"><table className="tk-table"><tbody>
            {services.map(([label, ok, vars]) => (
              <tr key={label}>
                <td><span className="tk-chip" style={{ ["--c" as string]: ok ? "var(--good)" : "var(--faint)" }}>{ok ? "Set" : "Not set"}</span></td>
                <td>{label}</td>
                <td className="dim" style={{ fontFamily: "var(--mono)", fontSize: 11 }}>{vars}</td>
              </tr>
            ))}
          </tbody></table></div>
        </div>

        <div className="tk-panel">
          <h3>Background jobs <small>run on a schedule; run them by hand here</small></h3>
          <div className="tk-table-wrap"><table className="tk-table">
            <tbody>
              {(Object.keys(JOBS) as (keyof typeof JOBS)[]).map((k) => {
                const r = runs.find((x) => x.job === k);
                return (
                  <tr key={k}>
                    <td>{JOBS[k].label}<div className="tk-note" style={{ margin: 0 }}>
                      {r ? `${new Date(r.startedAt).toLocaleString("en-GB", { timeZone: tz, dateStyle: "short", timeStyle: "short" })} · ${r.status}${r.message ? ` · ${r.message}` : ""}` : "never run"}
                    </div></td>
                    <td className="r"><form action={runJobAction}><input type="hidden" name="job" value={k} /><button className="tk-btn ghost small">Run now</button></form></td>
                  </tr>
                );
              })}
            </tbody>
          </table></div>
        </div>
      </section>
    </>
  );
}
