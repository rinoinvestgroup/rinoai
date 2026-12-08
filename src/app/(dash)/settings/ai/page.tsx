import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRole } from "@/lib/auth";
import { TZ } from "@/lib/env";
import { aiProvider, configuredChain, modelChain, monthUsage, providerKeyVar, requestedProvider } from "@/lib/ai";
import { PageHead } from "@/components/PageHead";
import { testAiAction, type AiTest } from "./actions";

const NAME: Record<string, string> = { openrouter: "OpenRouter", anthropic: "Anthropic (direct)", gemini: "Google Gemini", none: "None: template captions" };

export default async function AiSettingsPage() {
  await requireRole("admin", "approver");
  const p = aiProvider();
  const chain = modelChain(p);
  const usage = await monthUsage();
  const row = await db.query.settings.findFirst({ where: eq(schema.settings.key, "ai_test") });
  const test = row?.value as AiTest | undefined;
  const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone: TZ(), dateStyle: "short", timeStyle: "short" });
  const wanted = requestedProvider();

  return (
    <>
      <PageHead title="AI" sub="Writes captions and ideas. If no model answers, TICK uses template captions from listing data and the knowledge files." />

      <section className="tk-section tk-grid tk-2">
        <div className="tk-panel">
          <h3>In use <small>keys are never shown</small></h3>
          <table className="tk-table"><tbody>
            <tr><td className="dim">Provider</td><td><b>{NAME[p]}</b>{wanted !== "auto" && wanted !== p && <div className="tk-note" style={{ margin: 0 }}>AI_PROVIDER is “{wanted}”, but {providerKeyVar(wanted as never) || "its key"} is empty in .env.local.</div>}</td></tr>
            <tr><td className="dim">Order tried</td><td>
              {(p === "none" ? configuredChain() : chain).map((m, i) => <div key={m}>{i + 1}. {m}</div>)}
              <div>{(p === "none" ? configuredChain() : chain).length + 1}. Template captions (always available)</div>
            </td></tr>
          </tbody></table>
          {p === "none" && (
            <div className="tk-note">
              To turn AI on: open <b>openrouter.ai</b> → sign in → <b>Keys</b> → <b>Create key</b> → copy it into <code>.env.local</code> as
              <code> OPENROUTER_API_KEY=</code>… → restart TICK. Add credit under <b>Credits</b> for the Claude models (the free model works without credit, with daily limits).
            </div>
          )}
          <form action={testAiAction} style={{ marginTop: 12 }}><button className="tk-btn" disabled={p === "none"}>Test</button></form>
        </div>

        <div className="tk-panel">
          <h3>This month <small>estimated, USD</small></h3>
          <div style={{ fontSize: 28, fontWeight: 700 }}>${usage.total.toFixed(2)}</div>
          <div className="tk-note" style={{ margin: "2px 0 10px" }}>{usage.calls} AI calls. OpenRouter reports the real cost per call; direct Anthropic is estimated from list prices.</div>
          {usage.rows.length > 0 && (
            <table className="tk-table"><thead><tr><th>Model</th><th className="r">Calls</th><th className="r">OK</th><th className="r">Cost</th></tr></thead><tbody>
              {usage.rows.map((r) => <tr key={r.model}><td>{r.model}</td><td className="r">{r.calls}</td><td className="r">{r.ok}</td><td className="r">${r.cost.toFixed(3)}</td></tr>)}
            </tbody></table>
          )}
        </div>
      </section>

      {test && (
        <section className="tk-section tk-panel">
          <h3>Last test <small>{when(test.at)} · {NAME[test.provider] ?? test.provider}</small></h3>
          <table className="tk-table"><tbody>
            {test.key && <tr><td><span className="tk-chip" style={{ ["--c" as string]: test.key.ok ? "var(--good)" : "var(--bad)" }}>{test.key.ok ? "OK" : "Failed"}</span></td><td>API key</td><td>{test.key.message}</td></tr>}
            {test.models.map((m) => (
              <tr key={m.model}>
                <td><span className="tk-chip" style={{ ["--c" as string]: m.ok ? "var(--good)" : "var(--bad)" }}>{m.ok ? "OK" : "Failed"}</span></td>
                <td>{m.model}</td><td>{m.message} · {(m.ms / 1000).toFixed(1)} s</td>
              </tr>
            ))}
          </tbody></table>
        </section>
      )}
    </>
  );
}
