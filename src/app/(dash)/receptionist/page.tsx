import { requireRole } from "@/lib/auth";
import { getDays, lastDays } from "@/lib/period";
import { receptionist, overview, pct, hasAnyData } from "@/lib/metrics";
import { fmt, duration, OUTCOME_LABEL, TEAM_LABEL } from "@/lib/format";
import { TZ } from "@/lib/env";
import { Kpi, HBars, Split } from "@/components/charts/Simple";
import { Heatmap } from "@/components/charts/Heatmap";
import { StackedBars } from "@/components/charts/StackedBars";
import { PageHead } from "@/components/PageHead";
import { NoData } from "@/components/NoData";

export default async function ReceptionistPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole("head", "marketing", "sales_head");
  const days = await getDays(searchParams);
  if (!(await hasAnyData())) return <NoData />;
  const [r, o] = await Promise.all([receptionist(days), overview(days)]);
  const tz = TZ();
  const dayList = lastDays(days, tz);
  const values = Object.fromEntries(r.daily.map((d) => [d.day, { transferred: d.transferred, other: d.calls - d.transferred }]));

  return (
    <>
      <PageHead title="AI receptionist" sub="Every line answered 24/7. Property questions go to Properties, Spain business to the Spain team." />

      <div className="tk-grid tk-kpis">
        <Kpi label="Calls answered" tag={`${days}d`} value={fmt(o.calls)} change={pct(o.calls, o.callsPrev)} />
        <Kpi label="Passed to sales" value={fmt(o.transfers)} hint={o.calls ? `${Math.round((o.transfers / o.calls) * 100)}% of calls` : undefined} />
        <Kpi label="Leads created" value={fmt(o.callLeads)} hint="from calls, in Bitrix24" />
        <Kpi label="Average call" value={r.avgDurationSec ? duration(r.avgDurationSec) : "—"} hint="minutes:seconds" />
        <Kpi label="Languages" value={fmt(r.languages.filter((l) => l.label !== "Unknown").length)} hint={r.languages[0] ? `Most: ${r.languages[0].label}` : undefined} />
      </div>

      <section className="tk-section tk-grid tk-2">
        <div className="tk-panel">
          <h3>Where calls went <small>{days}d</small></h3>
          <Split parts={[
            { label: TEAM_LABEL.properties, value: r.routing.properties ?? 0, color: "var(--c-properties)" },
            { label: TEAM_LABEL.spain, value: r.routing.spain ?? 0, color: "var(--c-spain)" },
            { label: OUTCOME_LABEL.answered, value: r.routing.answered ?? 0, color: "var(--c-ai)" },
            { label: OUTCOME_LABEL.voicemail, value: r.routing.voicemail ?? 0, color: "var(--c-other)" },
            { label: OUTCOME_LABEL.missed, value: r.routing.missed ?? 0, color: "var(--bad)" },
          ]} />
          <h3 style={{ marginTop: 18 }}>Calls per day</h3>
          <StackedBars days={dayList} keys={["transferred", "other"]} values={values}
            labels={{ transferred: "Transferred", other: "Handled by AI" }} colors={{ transferred: "var(--c-properties)", other: "var(--c-ai)" }} height={170} />
        </div>
        <div className="tk-panel">
          <h3>Caller language <small>{days}d</small></h3>
          <HBars items={r.languages.slice(0, 8).map((l) => ({ label: l.label, value: l.value, color: "var(--c-ai)" }))} />
        </div>
      </section>

      <section className="tk-section">
        <div className="tk-panel">
          <h3>When people call <small>day and hour, {tz}</small></h3>
          <Heatmap cells={r.heat} />
        </div>
      </section>

      <section className="tk-section">
        <h2>Line board <small>latest calls</small></h2>
        <div className="tk-calls">
          {r.recent.length === 0 && <p className="tk-note">No calls yet.</p>}
          {r.recent.map((c) => (
            <div className="tk-call" key={c.id}>
              <div className="time">
                {c.startedAt.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: tz })}<br />
                {c.startedAt.toLocaleDateString("en-GB", { day: "2-digit", month: "short", timeZone: tz })}
              </div>
              <div style={{ minWidth: 0 }}>
                <div>{c.topic ?? "Call"} <span className="tk-note" style={{ margin: 0 }}>· {c.from ?? "unknown"} → line {c.line ?? "—"} · {c.language ?? "—"} · {duration(c.durationSec)}</span></div>
                {c.summary && <div className="sum">{c.summary}</div>}
              </div>
              <div style={{ textAlign: "right" }}>
                <span className="tk-chip" style={{ ["--c" as string]: c.team === "spain" ? "var(--c-spain)" : c.team ? "var(--c-properties)" : "var(--c-ai)" }}>
                  {c.outcome === "transferred" && c.team ? `To ${TEAM_LABEL[c.team]}` : OUTCOME_LABEL[c.outcome] ?? c.outcome}
                </span>
                {c.leadId && <div className="tk-note">Lead #{c.leadId}</div>}
              </div>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
