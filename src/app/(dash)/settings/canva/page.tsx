/* eslint-disable @next/next/no-img-element -- Canva thumbnails and test exports shown as they are */
import { eq, gte, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRole } from "@/lib/auth";
import { TZ } from "@/lib/env";
import { CANVA_SCOPES, canvaAppType, canvaConfigured, CREDIT_USD } from "@/lib/integrations/canva";
import { CANVA_FIELDS } from "@/lib/creative/canva-fill";
import { savedCanvaTemplates } from "@/lib/creative/canva-templates";
import { PageHead } from "@/components/PageHead";
import { testCanvaAction, testTemplateAction, type CanvaTemplateTest, type CanvaTest } from "./actions";

export const dynamic = "force-dynamic";

export default async function CanvaSettingsPage() {
  await requireRole("admin", "approver");
  const get = async <T,>(key: string) => (await db.query.settings.findFirst({ where: eq(schema.settings.key, key) }))?.value as T | undefined;
  const test = await get<CanvaTest>("canva_test");
  const tplTest = await get<CanvaTemplateTest>("canva_template_test");
  const saved = await savedCanvaTemplates();
  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  const [use] = await db.select({
    credits: sql<number>`coalesce(sum(${schema.canvaJobs.credits}), 0)::int`,
    jobs: sql<number>`count(*)::int`, failed: sql<number>`count(*) filter (where not ${schema.canvaJobs.ok})::int`,
  }).from(schema.canvaJobs).where(gte(schema.canvaJobs.at, monthStart));
  const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone: TZ(), dateStyle: "short", timeStyle: "short" });
  const idSet = !!process.env.CANVA_CLIENT_ID?.trim();
  const secretSet = !!process.env.CANVA_CLIENT_SECRET?.trim();
  const chip = (ok: boolean, text: string) => <span className="tk-chip" style={{ ["--c" as string]: ok ? "var(--good)" : "var(--bad)" }}>{text}</span>;

  return (
    <>
      <PageHead title="Canva" sub="Optional. TICK fills Rino's Canva brand templates with real listing data or knowledge facts, then exports the image. Without Canva, the built-in templates are used." />

      <section className="tk-section tk-grid tk-2">
        <div className="tk-panel">
          <h3>Connection <small>service app · keys are never shown</small></h3>
          <table className="tk-table"><tbody>
            <tr><td>CANVA_CLIENT_ID</td><td>{chip(idSet, idSet ? "set" : "empty")}</td></tr>
            <tr><td>CANVA_CLIENT_SECRET</td><td>{chip(secretSet, secretSet ? "set" : "empty")}</td></tr>
            <tr><td>CANVA_APP_TYPE</td><td>{chip(canvaAppType() === "service", canvaAppType())}</td></tr>
            <tr><td>Last test</td><td>{test ? <>{chip(test.ok, test.ok ? "OK" : "Failed")} {test.message} <span className="dim">· {when(test.at)}</span></> : <span className="dim">not tested</span>}</td></tr>
          </tbody></table>
          <form action={testCanvaAction} style={{ marginTop: 10 }}><button className="tk-btn" disabled={!canvaConfigured()}>Test connection + refresh templates</button></form>
          <p className="tk-note">Free: getting a token and reading templates use no credits. The Developer Portal must have these scopes ticked (your app → Scopes): {CANVA_SCOPES.join(", ")}.</p>
        </div>

        <div className="tk-panel">
          <h3>Credits this month <small>Canva API credits, US$0.01 each</small></h3>
          <div style={{ fontSize: 28, fontWeight: 700 }}>{use.credits} credits</div>
          <div className="tk-note" style={{ margin: "2px 0 10px" }}>≈ US${(use.credits * CREDIT_USD).toFixed(2)} · {use.jobs} autofill job{use.jobs === 1 ? "" : "s"}{use.failed ? ` (${use.failed} failed, credits returned)` : ""}</div>
          <p className="tk-note">Autofill costs 10 credits per page (≈ US$0.10). Export and uploads are free. Credits are bought as API packs in the Canva Developer Portal → your app → API credits (team owner or admin); a service app can&apos;t make any request until a pack is bought. Packs expire after 12 months.</p>
        </div>
      </section>

      {tplTest && (
        <section className="tk-section tk-panel">
          <h3>Last template test <small>{tplTest.title} · {when(tplTest.at)}</small></h3>
          <p>{chip(tplTest.ok, tplTest.ok ? "OK" : "Failed")} {tplTest.message}{tplTest.credits ? ` · ${tplTest.credits} credits` : ""}</p>
          {tplTest.usedListing && <p className="tk-note">Filled with: {tplTest.usedListing}</p>}
          {tplTest.editUrl && <p><a className="tk-link" href={tplTest.editUrl} target="_blank" rel="noreferrer">Open the filled design in Canva →</a></p>}
          {tplTest.images.length > 0 && <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>{tplTest.images.map((u) => <img key={u} src={u} alt="" style={{ maxWidth: 300, borderRadius: 8, border: "1px solid var(--line)" }} />)}</div>}
        </section>
      )}

      <section className="tk-section tk-panel">
        <h3>Brand templates {saved && <small>refreshed {when(saved.at)}</small>}</h3>
        {!saved && <p className="tk-note">Press Test connection to load your brand templates.</p>}
        {saved && !saved.templates.length && <p className="tk-note">No brand templates found. In Canva: open a design → Share → Publish as brand template, and add data fields (Apps → Bulk create / Data autofill).</p>}
        {saved && saved.templates.length > 0 && (
          <div className="tk-table-wrap"><table className="tk-table"><tbody>
            {saved.templates.map((t) => (
              <tr key={t.id}>
                <td style={{ width: 90 }}>{t.thumb ? <img src={t.thumb} alt="" style={{ width: 80, borderRadius: 6 }} /> : null}</td>
                <td><b>{t.title}</b><div className="dim">{t.listing ? "For listing posts" : "For text posts (tips, facts, greetings)"}</div></td>
                <td>
                  {Object.entries(t.fields).map(([f, type]) => (
                    <span key={f} className="tk-chip" style={{ ["--c" as string]: t.unknown.includes(f) ? "var(--bad)" : "var(--good)", marginRight: 4 }}>{f} · {type}</span>
                  ))}
                  {t.unknown.length > 0 && <div className="tk-note" style={{ margin: "4px 0 0" }}>Can&apos;t use yet: rename the red fields in Canva to names below.</div>}
                </td>
                <td className="r"><form action={testTemplateAction}><input type="hidden" name="templateId" value={t.id} /><button className="tk-btn ghost small" disabled={t.unknown.length > 0} title="Uses Canva API credits (10 per page)">Test (≈10 credits/page)</button></form></td>
              </tr>
            ))}
          </tbody></table></div>
        )}
      </section>

      <section className="tk-section tk-panel">
        <h3>Field names TICK fills <small>name your template&apos;s data fields like this</small></h3>
        <p className="tk-note">Every field in a template must be one of these, or TICK won&apos;t use it (otherwise Canva keeps the template&apos;s sample text or photo). Case, spaces, &quot;-&quot; and &quot;_&quot; don&apos;t matter. Dubai listing templates must have a permit field.</p>
        <div className="tk-table-wrap"><table className="tk-table"><tbody>
          {CANVA_FIELDS.map((f) => <tr key={f.names[0]}><td style={{ fontFamily: "var(--mono)", fontSize: 12 }}>{f.names.slice(0, 6).join(", ")}{f.names.length > 6 ? ", …" : ""}</td><td>{f.what}</td></tr>)}
        </tbody></table></div>
      </section>
    </>
  );
}
