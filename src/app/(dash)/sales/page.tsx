import { requireRole } from "@/lib/auth";
import { getDays } from "@/lib/period";
import { pipeline, agentBoard, overview, hasAnyData } from "@/lib/metrics";
import { fmt, minutes, share, TEAM_LABEL } from "@/lib/format";
import { getSettings } from "@/lib/settings";
import { Kpi, Funnel } from "@/components/charts/Simple";
import { PageHead } from "@/components/PageHead";
import { AlertList } from "@/components/Alerts";
import { NoData } from "@/components/NoData";

export default async function SalesPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const s = await requireRole("head", "sales_head", "team_head");
  const days = await getDays(searchParams);
  if (!(await hasAnyData())) return <NoData />;
  const teamFilter = s.role === "team_head" ? s.team : null;
  const [pipe, board, o, settings] = await Promise.all([pipeline(days), agentBoard(days, teamFilter), overview(days), getSettings()]);
  const teams = (teamFilter ? [teamFilter] : ["properties", "spain"]).map((t) => pipe.find((p) => p.team === t) ?? { team: t, leads: 0, contacted: 0, qualified: 0, viewing: 0, won: 0 });
  const unassigned = pipe.find((p) => p.team === "unassigned");

  return (
    <>
      <PageHead title="Sales · Bitrix24 pipeline" sub={teamFilter ? `${TEAM_LABEL[teamFilter]} team` : "Both teams, from Bitrix24"} />

      <div className="tk-grid tk-kpis">
        <Kpi label="Leads" tag={`${days}d`} value={fmt(o.leads)} />
        <Kpi label="Qualified" value={fmt(o.qualified)} hint={`${share(o.qualified, o.leads)} of leads`} />
        <Kpi label="Speed to lead" value={minutes(o.speedMin)} better="down" hint={`Target under ${settings.speedTargetMin} min`} />
        <Kpi label="Deals won" value={fmt(o.deals)} />
      </div>

      <section className="tk-section tk-grid tk-2">
        {teams.map((t) => (
          <div className="tk-panel" key={t.team}>
            <h3>{TEAM_LABEL[t.team] ?? t.team} <small>share of new leads reaching each stage</small></h3>
            <Funnel color={t.team === "spain" ? "var(--c-spain)" : "var(--c-properties)"} stages={[
              { label: "New leads", value: t.leads }, { label: "Contacted", value: t.contacted },
              { label: "Qualified", value: t.qualified }, { label: "Viewing", value: t.viewing }, { label: "Won", value: t.won },
            ]} />
          </div>
        ))}
      </section>
      {!teamFilter && unassigned && unassigned.leads > 0 && (
        <p className="tk-note">{fmt(unassigned.leads)} leads have no team yet. Set each agent’s team in Settings, or fill the Team field in Bitrix24.</p>
      )}

      <section className="tk-section">
        <h2>Agent leaderboard <small>{days}d</small></h2>
        <div className="tk-panel tk-table-wrap">
          <table className="tk-table">
            <thead><tr><th>Agent</th><th>Team</th><th className="r">Leads</th><th className="r">Called within 1h</th><th className="r">Qualified</th><th className="r">Viewings</th><th className="r">Deals</th><th className="r">Avg response</th></tr></thead>
            <tbody>
              {board.map((a) => (
                <tr key={a.id}>
                  <td>{a.name}</td>
                  <td className="dim">{TEAM_LABEL[a.team] ?? a.team}</td>
                  <td className="r">{fmt(a.leads)}</td>
                  <td className="r" style={{ color: a.leads && a.within1h / a.leads < 0.6 ? "var(--bad)" : undefined }}>{share(a.within1h, a.leads)}</td>
                  <td className="r">{fmt(a.qualified)}</td>
                  <td className="r">{fmt(a.viewings)}</td>
                  <td className="r"><b>{fmt(a.deals)}</b></td>
                  <td className="r" style={{ color: a.avgMin !== null && a.avgMin > settings.speedTargetMin ? "var(--warn)" : undefined }}>{minutes(a.avgMin)}</td>
                </tr>
              ))}
              {!board.length && <tr><td colSpan={8} className="dim">No agents with a team yet. Set teams in Settings → Agents.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section className="tk-section">
        <h2>Slow follow-up <small>leads waiting for a first call</small></h2>
        <div className="tk-panel"><AlertList filter={(r) => r.startsWith("followup")} /></div>
      </section>
    </>
  );
}
