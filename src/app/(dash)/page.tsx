/* eslint-disable @next/next/no-img-element -- thumbnails come from storage */
import Link from "next/link";
import { TZDate } from "@date-fns/tz";
import { and, asc, desc, eq, gte, inArray, isNull, lt, notInArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRole } from "@/lib/auth";
import { TZ } from "@/lib/env";
import { canApprove } from "@/lib/roles";
import { aiLabel, modelChain } from "@/lib/ai";
import { notifyConfigured } from "@/lib/integrations/notify";
import { getPublishing, publisher, PLATFORMS } from "@/lib/publish";
import { PLATFORM_LABEL, STATUS_COLOR, STATUS_LABEL, type ItemWithAssets } from "@/lib/content/queries";
import { PageHead } from "@/components/PageHead";
import { markNotificationsReadAction, planWeekAction, suggestIdeasAction } from "./actions";

export const dynamic = "force-dynamic";

const fmt = (d: Date | null | undefined, tz: string, withDay = true) => (d ? new Intl.DateTimeFormat("en-GB", {
  timeZone: tz, ...(withDay ? { weekday: "short", day: "numeric", month: "short" } : {}), hour: "2-digit", minute: "2-digit",
}).format(d) : "never");

/** Platform modes: Not connected / Dry run / Live. Asks Upload-Post only when its key is set (5 s max). */
async function platformModes() {
  const live = (await getPublishing()).live;
  const p = publisher();
  if (!p.configured()) return { modes: PLATFORMS.map((pl) => ({ pl, mode: "Not connected" })), note: "Upload-Post key not set" };
  try {
    const r = await Promise.race([p.accounts(), new Promise<never>((_, rej) => setTimeout(() => rej(new Error("timeout")), 5000))]);
    return {
      modes: PLATFORMS.map((pl) => {
        const a = r.accounts.find((x) => x.platform === pl);
        return { pl, mode: !a?.connected ? "Not connected" : a.needsReconnect ? "Reconnect" : live[pl] ? "Live" : "Dry run" };
      }),
      note: "",
    };
  } catch (e) {
    return { modes: PLATFORMS.map((pl) => ({ pl, mode: "Unknown" })), note: `Upload-Post didn't answer (${(e as Error).message})` };
  }
}

export default async function Dashboard({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const me = await requireRole();
  const sp = await searchParams;
  const tz = TZ();
  const now = new TZDate(new Date(), tz);
  const monday = new TZDate(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7), 0, 0, 0, tz);
  const sunday = new TZDate(monday.getFullYear(), monday.getMonth(), monday.getDate() + 7, 0, 0, 0, tz);
  // Next weekly plan: Monday 07:00 Dubai (vercel.json). Today if it's Monday before 07:00.
  const thisMon7 = new TZDate(monday.getFullYear(), monday.getMonth(), monday.getDate(), 7, 0, 0, tz);
  const nextPlan = +now < +thisMon7 ? thisMon7 : new TZDate(monday.getFullYear(), monday.getMonth(), monday.getDate() + 7, 7, 0, 0, tz);

  const ci = schema.contentItems;
  const counts = await db.select({ status: ci.status, n: sql<number>`count(*)::int` }).from(ci)
    .where(and(gte(ci.scheduledAt, new Date(+monday)), lt(ci.scheduledAt, new Date(+sunday)))).groupBy(ci.status);
  const n = (...st: string[]) => counts.filter((c) => st.includes(c.status)).reduce((s, c) => s + c.n, 0);
  const [{ waitingAll }] = await db.select({ waitingAll: sql<number>`count(*)::int` }).from(ci).where(eq(ci.status, "needs_review"));
  const tiles = [
    { label: "Scheduled", value: n("approved", "scheduled"), href: "/calendar?status=scheduled", c: "var(--good)" },
    { label: "Waiting for approval", value: n("needs_review", "changes_requested"), href: "/approvals", c: "var(--warn)" },
    { label: "Published", value: n("published"), href: "/calendar?status=published", c: "var(--good)" },
    { label: "Failed", value: n("failed"), href: "/calendar?status=failed", c: "var(--bad)" },
    { label: "Drafts", value: n("draft", "idea"), href: "/calendar?status=draft", c: "var(--faint)" },
  ];

  const nextRows = await db.select().from(ci).where(and(gte(ci.scheduledAt, new Date()), notInArray(ci.status, ["rejected", "published"]))).orderBy(asc(ci.scheduledAt)).limit(5);
  const assets = nextRows.length ? await db.select().from(schema.contentAssets).where(inArray(schema.contentAssets.itemId, nextRows.map((r) => r.id))).orderBy(asc(schema.contentAssets.position)) : [];
  const next: ItemWithAssets[] = nextRows.map((r) => ({ ...r, assets: assets.filter((a) => a.itemId === r.id) }));

  const lastRun = async (job: string) => (await db.select().from(schema.syncRuns).where(eq(schema.syncRuns.job, job)).orderBy(desc(schema.syncRuns.startedAt)).limit(1))[0];
  const [plan, listings] = await Promise.all([lastRun("content-week"), lastRun("listings")]);
  const chain = modelChain();
  const { modes, note } = await platformModes();
  const bitrix = notifyConfigured();
  const notes = await db.select().from(schema.notifications).where(and(isNull(schema.notifications.readAt), eq(schema.notifications.emailed, false))).orderBy(desc(schema.notifications.at)).limit(5);
  const approver = canApprove(me.role);

  return (
    <>
      <PageHead title="Dashboard" sub={`This week · ${fmt(new Date(+monday), tz).split(",")[0]} – ${new Intl.DateTimeFormat("en-GB", { timeZone: tz, day: "numeric", month: "short" }).format(new Date(+sunday - 1))}`}
        action={
          <div className="tk-actions">
            <form action={planWeekAction}><button className="tk-btn" disabled={!approver} title={approver ? "" : "Approvers and admins only"}>Plan next week now</button></form>
            <form action={suggestIdeasAction}><button className="tk-btn ghost">Suggest ideas</button></form>
            <Link href="/create" className="tk-btn ghost">Create post</Link>
          </div>
        } />

      {sp.planned && <div className="tk-panel tk-flash">{sp.planned}</div>}

      {notes.length > 0 && (
        <section className="tk-section tk-panel">
          <h3>Notifications <small>{bitrix ? "not delivered to Bitrix24, so they show here" : "Bitrix24 isn't set up (BITRIX_WEBHOOK_URL), so they show here"}</small></h3>
          {notes.map((x) => (
            <div key={x.id} className="tk-notif">
              <b>{x.subject}</b> <span className="dim">· {fmt(x.at, tz)}</span>
              <div>{x.message}</div>
              {x.link && <Link className="tk-link" href={x.link}>Open →</Link>}
            </div>
          ))}
          <form action={markNotificationsReadAction}><button className="tk-btn ghost small">Mark all read</button></form>
        </section>
      )}

      <section className="tk-section tk-stats">
        {tiles.map((t) => (
          <Link key={t.label} href={t.href} className="tk-panel tk-stat tk-card-link">
            <span className="tk-stat-n">{t.value}</span>
            <span className="tk-chip" style={{ ["--c" as string]: t.c }}>{t.label}</span>
          </Link>
        ))}
      </section>
      {waitingAll > n("needs_review") && <p className="tk-note">{waitingAll} waiting for approval in total (including other weeks).</p>}

      <section className="tk-section">
        <h2>Next 5 posts</h2>
        {!next.length && <div className="tk-panel">Nothing scheduled yet. Press <b>Plan next week now</b> or <Link className="tk-link" href="/create">Create post</Link>.</div>}
        <div className="tk-next">
          {next.map((i) => (
            <Link key={i.id} href={`/create?id=${i.id}`} className="tk-next-row tk-card-link">
              {i.assets[0] && i.assets[0].kind !== "video" ? <img src={i.assets[0].url} alt="" className="tk-next-thumb" loading="lazy" /> : <div className="tk-next-thumb tk-item-empty">{i.assets[0]?.kind === "video" ? "Video" : "No image"}</div>}
              <div className="tk-next-body">
                <div className="tk-item-title">{i.brief ?? i.format}</div>
                <div className="tk-note" style={{ margin: 0 }}>{fmt(i.scheduledAt, tz)} · {i.format} · {i.platforms.map((p) => PLATFORM_LABEL[p] ?? p).join(", ")}</div>
              </div>
              <span className="tk-chip" style={{ ["--c" as string]: STATUS_COLOR[i.status] ?? "var(--faint)" }}>{STATUS_LABEL[i.status] ?? i.status}</span>
            </Link>
          ))}
        </div>
      </section>

      <section className="tk-section tk-panel">
        <h3>Automation</h3>
        <div className="tk-table-wrap"><table className="tk-table"><tbody>
          <tr><td className="dim">Weekly plan</td><td>Next: {fmt(new Date(+nextPlan), tz)} (once TICK is online) · Last: {plan ? `${fmt(plan.startedAt, tz)} · ${plan.status}` : "never"}</td></tr>
          <tr><td className="dim">Listings sync</td><td>Last: {listings ? `${fmt(listings.startedAt, tz)} · ${listings.status}${listings.rows ? ` · ${listings.rows} listings` : ""}` : "never"}</td></tr>
          <tr><td className="dim">AI</td><td>{chain.length ? aiLabel() : <>Template captions (no AI key) · <Link className="tk-link" href="/settings/ai">set up</Link></>}</td></tr>
          <tr><td className="dim">Platforms</td><td>
            <div className="tk-modes">
              {modes.map((m) => <span key={m.pl} className="tk-chip" style={{ ["--c" as string]: m.mode === "Live" ? "var(--good)" : m.mode === "Dry run" ? "var(--warn)" : "var(--faint)" }}>{PLATFORM_LABEL[m.pl]}: {m.mode}</span>)}
            </div>
            {note && <div className="tk-note" style={{ margin: "4px 0 0" }}>{note}</div>}
          </td></tr>
          <tr><td className="dim">Notifications</td><td>{bitrix ? "Bitrix24 notifications (and here if sending fails)" : "On this Dashboard (Bitrix24 not set up)"}</td></tr>
        </tbody></table></div>
      </section>
    </>
  );
}
