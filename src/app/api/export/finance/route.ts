import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { getSession } from "@/lib/auth";
import { finance, overview, spendDaily } from "@/lib/metrics";
import { TEAM_LABEL, CHANNEL_LABEL } from "@/lib/format";

export const dynamic = "force-dynamic";

/** Finance export for the accountant: summary, deals, campaigns and daily spend. ?d=14&format=csv|xlsx */
export async function GET(req: Request) {
  const s = await getSession();
  if (!s || !["head", "accountant"].includes(s.role)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const u = new URL(req.url);
  const days = Math.min(365, Math.max(1, Number(u.searchParams.get("d")) || 14));
  const format = u.searchParams.get("format") === "csv" ? "csv" : "xlsx";
  const [f, o, sd] = await Promise.all([finance(days), overview(days), spendDaily(days)]);
  const stamp = new Date().toISOString().slice(0, 10);

  if (format === "csv") {
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const lines = [
      ["Closed", "Deal ID", "Deal", "Team", "Agent", "Lead source", "Value AED", "Commission AED"].map(esc).join(","),
      ...f.deals.map((d) => [d.closedAt.toISOString().slice(0, 10), d.id, d.title, d.team ? TEAM_LABEL[d.team] : "", d.agent ?? "",
        d.channel ? CHANNEL_LABEL[d.channel] ?? d.channel : "", d.amount, d.commission].map(esc).join(",")),
    ];
    return new Response("﻿" + lines.join("\r\n"), {
      headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="tick-deals-${days}d-${stamp}.csv"` },
    });
  }

  const wb = new ExcelJS.Workbook();
  wb.creator = "TICK";
  const head = (ws: ExcelJS.Worksheet) => { ws.getRow(1).font = { bold: true }; ws.views = [{ state: "frozen", ySplit: 1 }]; };

  const sum = wb.addWorksheet("Summary");
  sum.columns = [{ header: "Measure", key: "k", width: 34 }, { header: `Last ${days} days`, key: "v", width: 18 }, { header: "Notes", key: "n", width: 50 }];
  sum.addRows([
    { k: "Ad spend (AED)", v: Math.round(o.spend), n: "Meta + LinkedIn" },
    { k: "Ad spend, previous period (AED)", v: Math.round(o.spendPrev) },
    { k: "Leads from ads", v: o.adLeads },
    { k: "Cost per ad lead (AED)", v: o.cpl ? Math.round(o.cpl) : null, n: "Ad spend ÷ leads from ads" },
    { k: "Cost per qualified lead (AED)", v: o.cpql ? Math.round(o.cpql) : null, n: "Ad spend ÷ qualified ad leads" },
    { k: "Deals won", v: o.deals },
    { k: "Cost per deal (AED)", v: o.cpd ? Math.round(o.cpd) : null, n: "Ad spend ÷ all deals won (any channel)" },
    { k: "Deal value (AED)", v: Math.round(o.revenue) },
    { k: "Commission (AED)", v: Math.round(o.commission) },
    ...["properties", "spain"].map((t) => ({ k: `Spend · ${TEAM_LABEL[t]} (AED)`, v: Math.round(f.spendByTeam[t] ?? 0) })),
  ]);
  head(sum);

  const dl = wb.addWorksheet("Deals");
  dl.columns = [
    { header: "Closed", key: "closed", width: 12 }, { header: "Deal ID", key: "id", width: 10 }, { header: "Deal", key: "title", width: 40 },
    { header: "Team", key: "team", width: 16 }, { header: "Agent", key: "agent", width: 22 }, { header: "Lead source", key: "src", width: 18 },
    { header: "Value AED", key: "amount", width: 14, style: { numFmt: "#,##0" } }, { header: "Commission AED", key: "comm", width: 16, style: { numFmt: "#,##0" } },
  ];
  f.deals.forEach((d) => dl.addRow({ closed: d.closedAt, id: d.id, title: d.title, team: d.team ? TEAM_LABEL[d.team] : "", agent: d.agent,
    src: d.channel ? CHANNEL_LABEL[d.channel] ?? d.channel : "", amount: d.amount, comm: d.commission }));
  if (f.deals.length) dl.addRow({ title: "Total", amount: { formula: `SUM(G2:G${f.deals.length + 1})` }, comm: { formula: `SUM(H2:H${f.deals.length + 1})` } }).font = { bold: true };
  head(dl);

  const cp = wb.addWorksheet("Campaigns");
  cp.columns = [
    { header: "Platform", key: "p", width: 11 }, { header: "Campaign", key: "name", width: 40 }, { header: "Team", key: "team", width: 16 },
    { header: "Spend AED", key: "spend", width: 13, style: { numFmt: "#,##0" } }, { header: "Impressions", key: "imp", width: 13, style: { numFmt: "#,##0" } },
    { header: "Clicks", key: "clicks", width: 10 }, { header: "Form leads", key: "leads", width: 11 }, { header: "Cost / lead AED", key: "cpl", width: 15, style: { numFmt: "#,##0" } },
  ];
  f.campaigns.forEach((c, i) => cp.addRow({ p: c.platform, name: c.name, team: c.team ? TEAM_LABEL[c.team] : "", spend: c.spend, imp: c.impressions,
    clicks: c.clicks, leads: c.leads, cpl: { formula: `IF(G${i + 2}>0,D${i + 2}/G${i + 2},"")` } }));
  head(cp);

  const sp = wb.addWorksheet("Daily spend");
  sp.columns = [{ header: "Day", key: "day", width: 12 }, { header: "Platform", key: "p", width: 11 }, { header: "Spend AED", key: "s", width: 13, style: { numFmt: "#,##0.00" } }];
  sd.forEach((r) => sp.addRow({ day: r.day, p: r.platform, s: r.spend }));
  head(sp);

  const buf = await wb.xlsx.writeBuffer();
  return new Response(buf as ArrayBuffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="tick-finance-${days}d-${stamp}.xlsx"`,
    },
  });
}
