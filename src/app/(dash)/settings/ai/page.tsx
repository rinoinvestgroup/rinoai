import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRole } from "@/lib/auth";
import { env, TZ } from "@/lib/env";
import { configuredChain, hasKey, monthUsage, PROVIDER_LABEL, PROVIDERS, providerKeyVar } from "@/lib/ai";
import { PageHead } from "@/components/PageHead";
import { testAiAction, type AiTest } from "./actions";

export default async function AiSettingsPage() {
  await requireRole("admin", "approver");
  const chain = configuredChain();
  const usage = await monthUsage();
  const row = await db.query.settings.findFirst({ where: eq(schema.settings.key, "ai_test") });
  const test = row?.value as AiTest | undefined;
  const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone: TZ(), dateStyle: "short", timeStyle: "short" });
  const overrides = ["CAPTIONS", "ARABIC", "IDEAS"].map((t) => [t, env(`AI_MODEL_${t}`)] as const).filter(([, v]) => v);

  return (
    <>
      <PageHead title="AI" sub="Writes captions and ideas. If no model answers, TICK writes template captions from listing data and the knowledge files." />

      <section className="tk-section tk-grid tk-2">
        <div className="tk-panel">
          <h3>Order tried <small>keys are never shown</small></h3>
          <table className="tk-table"><tbody>
            {chain.map((s, i) => (
              <tr key={`${s.provider}:${s.model}`}>
                <td>{i + 1}.</td>
                <td><b>{PROVIDER_LABEL[s.provider]}</b> · {s.model}</td>
                <td><span className="tk-chip" style={{ ["--c" as string]: hasKey(s.provider) ? "var(--good)" : "var(--faint)" }}>{hasKey(s.provider) ? "key set" : `${providerKeyVar(s.provider)} empty: skipped`}</span></td>
              </tr>
            ))}
            <tr><td>{chain.length + 1}.</td><td><b>Template captions</b> (no AI, always works)</td><td /></tr>
          </tbody></table>
          {overrides.length > 0 && <p className="tk-note">Overrides: {overrides.map(([t, v]) => `${t.toLowerCase()} → ${v}`).join(" · ")}</p>}
          <p className="tk-note">Change the order in .env.local: AI_PROVIDER + AI_MODEL, AI_FALLBACK_PROVIDER + AI_FALLBACK_MODEL. Optional per task: AI_MODEL_ARABIC, AI_MODEL_IDEAS. Restart TICK after editing.</p>
        </div>

        <div className="tk-panel">
          <h3>This month <small>estimated, USD</small></h3>
          <div style={{ fontSize: 28, fontWeight: 700 }}>${usage.total.toFixed(usage.total < 1 ? 4 : 2)}</div>
          <div className="tk-note" style={{ margin: "2px 0 10px" }}>{usage.calls} AI calls, estimated from list prices (Gemini thinking tokens count as output).</div>
          {usage.rows.length > 0 && (
            <div className="tk-table-wrap"><table className="tk-table"><thead><tr><th>Model</th><th className="r">Calls</th><th className="r">OK</th><th className="r">Tokens</th><th className="r">Cost</th></tr></thead><tbody>
              {usage.rows.map((r) => <tr key={`${r.provider}:${r.model}`}><td>{r.model}</td><td className="r">{r.calls}</td><td className="r">{r.ok}</td><td className="r">{r.tokens.toLocaleString("en-US")}</td><td className="r">${r.cost.toFixed(4)}</td></tr>)}
            </tbody></table></div>
          )}
        </div>
      </section>

      <section className="tk-section tk-panel">
        <h3>Keys {test && <small>last test {when(test.at)}</small>}</h3>
        <div className="tk-table-wrap"><table className="tk-table"><tbody>
          {PROVIDERS.map((p) => {
            const r = test?.results.find((x) => x.provider === p);
            return (
              <tr key={p}>
                <td><b>{PROVIDER_LABEL[p]}</b><div className="dim" style={{ fontFamily: "var(--mono)", fontSize: 11 }}>{providerKeyVar(p)}{hasKey(p) ? "" : " (empty)"}</div></td>
                <td>{r ? <><span className="tk-chip" style={{ ["--c" as string]: r.ok ? "var(--good)" : "var(--bad)" }}>{r.ok ? "OK" : "Failed"}</span> {r.model} · {r.message}{r.ms ? ` · ${(r.ms / 1000).toFixed(1)} s` : ""}</> : <span className="dim">not tested</span>}</td>
                <td className="r"><form action={testAiAction}><input type="hidden" name="provider" value={p} /><button className="tk-btn ghost small" disabled={!hasKey(p)}>Test</button></form></td>
              </tr>
            );
          })}
        </tbody></table></div>
        <form action={testAiAction} style={{ marginTop: 10 }}><input type="hidden" name="provider" value="all" /><button className="tk-btn">Test all keys</button></form>
      </section>
    </>
  );
}
