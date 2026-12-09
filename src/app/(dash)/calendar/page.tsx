import Link from "next/link";
import { TZDate } from "@date-fns/tz";
import { requireRole } from "@/lib/auth";
import { getBrand, PLATFORMS } from "@/lib/brand";
import { TZ } from "@/lib/env";
import { itemsBetween, PLATFORM_LABEL, STATUS_COLOR, STATUS_LABEL, type ItemWithAssets } from "@/lib/content/queries";
import { PageHead } from "@/components/PageHead";
import { Board, type Day, type Week } from "./Board";

export const dynamic = "force-dynamic";

// Status filter groups (Dashboard tiles link here with ?status=…).
const GROUPS: Record<string, [string, string[]]> = {
  waiting: ["Waiting for approval", ["needs_review", "changes_requested"]],
  scheduled: ["Approved / scheduled", ["approved", "scheduled"]],
  draft: ["Drafts", ["draft", "idea"]],
  published: ["Published", ["published"]],
  failed: ["Failed", ["failed"]],
  skipped: ["Skipped", ["rejected"]],
};
const LOCKED = ["publishing", "published"];
const pad = (n: number) => String(n).padStart(2, "0");

export default async function CalendarPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireRole();
  const sp = await searchParams;
  const tz = TZ();
  const brand = await getBrand();
  const view = sp.view === "week" ? "week" : "month";
  const now = new TZDate(new Date(), tz);
  const m = sp.d?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const anchor = m ? new TZDate(+m[1], +m[2] - 1, +m[3], 0, 0, 0, tz) : new TZDate(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, tz);
  const mondayOf = (d: TZDate) => new TZDate(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7), 0, 0, 0, tz);
  const first = view === "month" ? mondayOf(new TZDate(anchor.getFullYear(), anchor.getMonth(), 1, 0, 0, 0, tz)) : mondayOf(anchor);
  const weeksN = view === "month" ? Math.ceil((((new TZDate(anchor.getFullYear(), anchor.getMonth() + 1, 0, 0, 0, 0, tz).getDate()) + ((new TZDate(anchor.getFullYear(), anchor.getMonth(), 1, 0, 0, 0, tz).getDay() + 6) % 7)) / 7)) : 1;
  const dayAt = (i: number) => new TZDate(first.getFullYear(), first.getMonth(), first.getDate() + i, 0, 0, 0, tz);
  const end = dayAt(weeksN * 7);

  const only = sp.status && GROUPS[sp.status] ? GROUPS[sp.status][1] : null;
  const all = await itemsBetween(new Date(+first), new Date(+end));
  const items = all.filter((i) => (!only || only.includes(i.status)) && (!sp.platform || i.platforms.includes(sp.platform)) && (!sp.pillar || i.pillar === sp.pillar) && (only?.includes("rejected") || i.status !== "rejected"));
  const key = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(d);
  const time = (d: Date) => new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit" }).format(d);
  const todayKey = key(now);

  // Gaps per week: what Settings → Brand asks for vs what's planned (not skipped), per platform.
  const gapsFor = (from: Date, to: Date) => {
    const inWeek = all.filter((i) => i.status !== "rejected" && i.scheduledAt && i.scheduledAt >= from && i.scheduledAt < to);
    const out: string[] = [];
    for (const p of PLATFORMS) {
      const f = brand.frequency[p];
      const want: [string, number, string[]][] = [["post", f.post + f.carousel, ["post", "carousel"]], ["story", f.story, ["story"]], [p === "youtube" ? "short" : "reel", f.reel, ["reel", "video"]]];
      for (const [label, n, formats] of want) {
        if (!n) continue;
        const have = inWeek.filter((i) => i.platforms.includes(p) && formats.includes(i.format)).length;
        if (have < n) out.push(`${PLATFORM_LABEL[p]} ${have} of ${n} ${n === 1 ? label : label === "story" ? "stories" : `${label}s`}`);
      }
    }
    return out;
  };

  const chip = (i: ItemWithAssets) => ({
    id: i.id, time: i.scheduledAt ? time(i.scheduledAt) : "", title: i.brief ?? i.trackingCode ?? "", status: i.status,
    statusLabel: STATUS_LABEL[i.status] ?? i.status, color: STATUS_COLOR[i.status] ?? "var(--faint)", format: i.format, platforms: i.platforms,
    thumb: i.assets.find((a) => a.kind === "image")?.url ?? null, locked: LOCKED.includes(i.status), blocking: !!i.compliance?.flags.some((f) => f.blocking),
  });
  const weeks: Week[] = Array.from({ length: weeksN }, (_, w) => {
    const days: Day[] = Array.from({ length: 7 }, (_, d) => {
      const date = dayAt(w * 7 + d);
      const k = key(date);
      return {
        key: k, dow: new Intl.DateTimeFormat("en-GB", { timeZone: tz, weekday: "short" }).format(date),
        label: new Intl.DateTimeFormat("en-GB", { timeZone: tz, day: "numeric", ...(date.getDate() === 1 || (w === 0 && d === 0) || view === "week" ? { month: "short" } : {}) }).format(date),
        inMonth: view === "week" || date.getMonth() === anchor.getMonth(), today: k === todayKey, past: k < todayKey,
        chips: items.filter((i) => i.scheduledAt && key(i.scheduledAt) === k).map(chip),
      };
    });
    const weekEnd = dayAt(w * 7 + 7);
    return { days, gaps: +weekEnd <= +now ? [] : gapsFor(new Date(+dayAt(w * 7)), new Date(+weekEnd)) }; // past weeks: no gap warnings
  });

  const ymdOf = (d: Date) => `${new TZDate(d, tz).getFullYear()}-${pad(new TZDate(d, tz).getMonth() + 1)}-${pad(new TZDate(d, tz).getDate())}`;
  const shift = view === "month" ? (n: number) => new TZDate(anchor.getFullYear(), anchor.getMonth() + n, 1, 0, 0, 0, tz) : (n: number) => new TZDate(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() + 7 * n, 0, 0, 0, tz);
  const qs = (over: Record<string, string | undefined>) => {
    const p = new URLSearchParams(Object.entries({ view, d: sp.d, platform: sp.platform, status: sp.status, pillar: sp.pillar, ...over }).filter(([, v]) => v) as [string, string][]);
    return `/calendar?${p}`;
  };
  const title = view === "month"
    ? new Intl.DateTimeFormat("en-GB", { timeZone: tz, month: "long", year: "numeric" }).format(anchor)
    : `${new Intl.DateTimeFormat("en-GB", { timeZone: tz, day: "numeric", month: "short" }).format(first)} – ${new Intl.DateTimeFormat("en-GB", { timeZone: tz, day: "numeric", month: "short", year: "numeric" }).format(dayAt(6))}`;

  return (
    <>
      <PageHead title="Calendar" sub="Drag an item to another day to reschedule it (same time). Click to open it." action={<Link href="/create" className="tk-btn ghost">Create post</Link>} />
      <div className="tk-panel tk-cal-bar">
        <div className="tk-actions">
          <Link className="tk-btn ghost small" href={qs({ d: ymdOf(shift(-1)) })} aria-label="Previous">←</Link>
          <b className="tk-cal-title">{title}</b>
          <Link className="tk-btn ghost small" href={qs({ d: ymdOf(shift(1)) })} aria-label="Next">→</Link>
          <Link className="tk-btn ghost small" href={qs({ d: undefined })}>Today</Link>
          <span className="tk-seg">
            <Link href={qs({ view: "month" })} aria-current={view === "month" ? "page" : undefined}>Month</Link>
            <Link href={qs({ view: "week" })} aria-current={view === "week" ? "page" : undefined}>Week</Link>
          </span>
        </div>
        <form className="tk-inline-form tk-cal-filters" action="/calendar">
          <input type="hidden" name="view" value={view} />
          {sp.d && <input type="hidden" name="d" value={sp.d} />}
          <select className="tk-select" name="platform" defaultValue={sp.platform ?? ""} aria-label="Platform"><option value="">All platforms</option>{PLATFORMS.map((p) => <option key={p} value={p}>{PLATFORM_LABEL[p]}</option>)}</select>
          <select className="tk-select" name="status" defaultValue={sp.status ?? ""} aria-label="Status"><option value="">All statuses</option>{Object.entries(GROUPS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select>
          <select className="tk-select" name="pillar" defaultValue={sp.pillar ?? ""} aria-label="Pillar"><option value="">All pillars</option>{brand.pillars.map((p) => <option key={p.name} value={p.name}>{p.name}</option>)}</select>
          <button className="tk-btn ghost small">Filter</button>
          {(sp.platform || sp.status || sp.pillar) && <Link className="tk-link" href={qs({ platform: undefined, status: undefined, pillar: undefined })}>Clear</Link>}
        </form>
      </div>
      <Board weeks={weeks} view={view} />
      {!items.length && <div className="tk-panel tk-section">Nothing here{only || sp.platform || sp.pillar ? " with these filters" : ""}. The weekly plan runs on Mondays at 07:00 (Dubai), or press “Plan next week now” on the Dashboard.</div>}
    </>
  );
}
