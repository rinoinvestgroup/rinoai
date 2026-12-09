// Weekly planner. Deterministic slot choice (no AI): slots come from Settings → Brand (frequency, pillars, priorities,
// best times), new listings, key dates (content/key-dates.json) and last month's results. The AI writes the hook and
// captions afterwards. What goes on each image comes only from listing data or content/knowledge (rule 2).
import { TZDate } from "@date-fns/tz";
import { and, desc, eq, gte, isNotNull, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Brand } from "@/lib/brand";
import { TZ } from "@/lib/env";
import { postReadyFacts } from "./knowledge";
import { trackingCode } from "./tracking";
import { keyDates } from "./key-dates";

/** Highest item number already used in that week's tracking codes (TK-yyww-nn), so new codes never collide. */
export async function usedTrackingNumber(weekStart: Date) {
  const prefix = trackingCode(weekStart, 0).slice(0, -2);
  const rows = await db.select({ code: schema.contentItems.trackingCode }).from(schema.contentItems)
    .where(sql`${schema.contentItems.trackingCode} like ${prefix + "%"}`);
  return rows.reduce((m, r) => Math.max(m, Number(r.code?.slice(prefix.length)) || 0), 0);
}

export type Kind = "spain-business" | "spain-property" | "dubai-property" | "insight" | "company";
type Slot = { format: "post" | "story" | "reel"; platforms: string[]; day: number; time: string; greeting?: { name: string; text: string; approx?: boolean } };

/** Maps a pillar name from Settings → Brand to the kind of content we can make for it. */
export function pillarKind(name: string): Kind {
  const n = name.toLowerCase();
  if (/spain/.test(n) && /(business|formation|education)/.test(n)) return "spain-business";
  if (/spain/.test(n) && /propert/.test(n)) return "spain-property";
  if (/dubai/.test(n)) return "dubai-property";
  if (/(insight|market)/.test(n)) return "insight";
  return "company";
}
const priorityKind = (p: string): Kind => {
  const n = p.toLowerCase();
  if (/business|formation/.test(n)) return "spain-business";
  if (/spain/.test(n)) return "spain-property";
  if (/dubai/.test(n)) return "dubai-property";
  return "company";
};

/** Monday 00:00 (Dubai) of the week to plan: today if it's Monday, else next Monday. */
export function weekToPlan(now = new Date(), tz = TZ()) {
  const local = new TZDate(now, tz);
  const dow = local.getDay(); // 0 = Sunday
  const add = dow === 1 ? 0 : (8 - dow) % 7 || 7;
  return new TZDate(local.getFullYear(), local.getMonth(), local.getDate() + add, 0, 0, 0, tz);
}
export const ymd = (d: Date, tz = TZ()) => new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
const fmtDay = (d: Date, tz = TZ()) => new Intl.DateTimeFormat("en-GB", { timeZone: tz, day: "numeric", month: "short" }).format(d);

/** Spreads n items over 7 days as evenly as possible. */
const spread = (n: number, offset = 0) => Array.from({ length: n }, (_, i) => (Math.floor((i * 7) / Math.max(n, 1)) + offset) % 7);

function slots(brand: Brand): Slot[] {
  const f = brand.frequency;
  const igPosts = f.instagram.post + f.instagram.carousel;
  const fbPosts = f.facebook.post + f.facebook.carousel;
  const stories = f.instagram.story + f.facebook.story;
  const times = brand.bestTimes.instagram.length ? brand.bestTimes.instagram : ["12:00", "19:30"];
  const out: Slot[] = [];
  // Feed posts: the first `fbPosts` of them also go to Facebook (same creative, Facebook caption). LinkedIn is added
  // later to the most suitable ones (see buildWeekPlan).
  const postDays = spread(Math.max(igPosts, fbPosts));
  postDays.forEach((day, i) => out.push({
    format: "post", day, time: times[i % times.length],
    platforms: [...(i < igPosts ? ["instagram"] : []), ...(i < fbPosts ? ["facebook"] : [])],
  }));
  // Stories go on days without a post where possible.
  const free = [0, 1, 2, 3, 4, 5, 6].filter((d) => !postDays.includes(d));
  const storyDays = stories <= free.length ? Array.from({ length: stories }, (_, i) => free[Math.floor((i * free.length) / stories)]) : spread(stories, 1);
  storyDays.forEach((day, i) => out.push({ format: "story", day, time: times[(i + 1) % times.length], platforms: ["instagram"] }));
  // Reels / Shorts: one video can go to Instagram, TikTok and YouTube together.
  const ig = f.instagram.reel + f.facebook.reel, tt = f.tiktok.reel, yt = f.youtube.reel;
  const reelTimes = brand.bestTimes.tiktok.length ? brand.bestTimes.tiktok : ["19:00"];
  spread(Math.max(ig, tt, yt), 2).forEach((day, i) => out.push({
    format: "reel", day, time: reelTimes[i % reelTimes.length],
    platforms: [...(i < ig ? ["instagram"] : []), ...(i < tt ? ["tiktok"] : []), ...(i < yt ? ["youtube"] : [])],
  }));
  return out.filter((s) => s.platforms.length);
}

/** Largest-remainder split of n slots over the pillar targets. */
function allocate(brand: Brand, n: number): Kind[] {
  const total = brand.pillars.reduce((s, p) => s + p.target, 0) || 1;
  const rows = brand.pillars.map((p) => ({ kind: pillarKind(p.name), exact: (p.target / total) * n }));
  const counts = rows.map((r) => Math.floor(r.exact));
  let left = n - counts.reduce((s, c) => s + c, 0);
  rows.map((r, i) => ({ i, rem: r.exact - Math.floor(r.exact) })).sort((a, b) => b.rem - a.rem).forEach(({ i }) => { if (left > 0) { counts[i]++; left--; } });
  return rows.flatMap((r, i) => Array(counts[i]).fill(r.kind) as Kind[]);
}

/** Pillar with the best engagement rate over the last 30 days (needs Step 8 metrics), or null. */
async function bestPillarLastMonth(): Promise<string | null> {
  const rows = await db.execute<{ pillar: string; rate: number }>(sql`
    select i.pillar, sum(m.likes + m.comments + m.saves + m.shares)::float / nullif(sum(m.reach), 0) as rate
    from content_metrics m join content_items i on i.id = m.item_id
    where m.day >= (current_date - 30) and i.pillar is not null
    group by i.pillar having sum(m.reach) > 0 order by rate desc limit 1`);
  return (rows as unknown as { pillar: string }[])[0]?.pillar ?? null;
}

export type PlannedItem = typeof schema.contentItems.$inferInsert;

/** Builds (but doesn't save) next week's items. */
export async function buildWeekPlan(brand: Brand, weekStart: Date) {
  const tz = TZ();
  const s = slots(brand);
  const dayDate = (day: number) => new TZDate(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + day, 0, 0, 0, tz);

  // Key dates this week with a greeting: a greeting story that day (replaces a story slot, or adds one).
  const weekEnd = ymd(dayDate(7));
  const greetings = (await keyDates()).filter((d) => d.greeting && d.date >= ymd(weekStart) && d.date < weekEnd);
  for (const g of greetings) {
    const day = [0, 1, 2, 3, 4, 5, 6].find((x) => ymd(dayDate(x)) === g.date) ?? 0;
    const storyIdx = s.map((x, i) => ({ x, i })).filter(({ x }) => x.format === "story" && !x.greeting).sort((a, b) => Math.abs(a.x.day - day) - Math.abs(b.x.day - day))[0]?.i;
    const slot: Slot = { format: "story", day, time: (brand.bestTimes.instagram[0] ?? "12:00"), platforms: ["instagram"], greeting: { name: g.name, text: g.greeting!, approx: g.approx } };
    if (storyIdx != null) s[storyIdx] = slot; else s.push(slot);
  }

  const open = s.filter((x) => !x.greeting);
  const pool = allocate(brand, open.length);
  const best = await bestPillarLastMonth();
  const bestKind = best ? pillarKind(best) : null;
  // Feed posts get one of each kind in management's priority order first (last month's best pillar first, once
  // results exist); stories and reels take the rest, preferring kinds with photos.
  const order = [...new Set([...(bestKind ? [bestKind] : []), ...brand.priorities.map(priorityKind), "spain-business", "spain-property", "dubai-property", "insight", "company"] as Kind[])];
  const take = (k: Kind) => { const i = pool.indexOf(k); if (i < 0) return null; pool.splice(i, 1); return k; };
  const takeFirst = (prefs: Kind[]) => { for (const k of prefs) if (take(k)) return k; return pool.shift() ?? "company"; };
  const kinds = new Map<Slot, Kind>();
  for (const slot of open.filter((x) => x.format === "post")) {
    kinds.set(slot, takeFirst(order));
    order.push(order.shift()!); // rotate so the next post starts with the next priority
  }
  for (const slot of open.filter((x) => x.format === "reel")) kinds.set(slot, takeFirst(["spain-property", "spain-business", "dubai-property", "company", "insight"]));
  for (const slot of open.filter((x) => x.format === "story")) kinds.set(slot, takeFirst(["spain-property", "dubai-property", "company", "spain-business", "insight"]));

  // LinkedIn: on the most professional feed posts, weekdays first (Mon–Fri = days 0–4).
  const liWanted = brand.frequency.linkedin.post + brand.frequency.linkedin.carousel;
  const liPref: Kind[] = ["spain-business", "insight", "company", "dubai-property", "spain-property"];
  const posts = open.filter((x) => x.format === "post").sort((a, b) => Number(a.day > 4) - Number(b.day > 4) || liPref.indexOf(kinds.get(a)!) - liPref.indexOf(kinds.get(b)!));
  posts.slice(0, liWanted).forEach((p) => p.platforms.push("linkedin"));

  // Sources: listings (newest first, not used in the last 4 weeks) and knowledge facts.
  const recent = await db.select({ id: schema.contentItems.listingId }).from(schema.contentItems)
    .where(and(isNotNull(schema.contentItems.listingId), gte(schema.contentItems.createdAt, new Date(Date.now() - 28 * 864e5))));
  const used = new Set(recent.map((r) => r.id));
  const pickListings = async (market: "spain" | "dubai", n: number) => {
    const rows = await db.select().from(schema.listingsCache).where(and(
      eq(schema.listingsCache.market, market), sql`${schema.listingsCache.status} like 'approved%'`, isNotNull(schema.listingsCache.price),
      sql`jsonb_array_length(${schema.listingsCache.photos}) >= 4`,
      ...(market === "dubai" ? [isNotNull(schema.listingsCache.permitNumber)] : []), // rule 3: Dubai only with a permit number
    )).orderBy(desc(sql`raw->>'createdAt'`)).limit(n + used.size);
    return rows.filter((r) => !used.has(r.id)).slice(0, n);
  };
  const need = (k: Kind) => [...kinds.values()].filter((x) => x === k).length;
  const spain = await pickListings("spain", need("spain-property"));
  const dubai = await pickListings("dubai", need("dubai-property"));
  // Facts used on images in the last 6 weeks go to the back of the queue, so weeks don't repeat the same facts.
  const lately = await db.select({ o: schema.contentItems.onImage }).from(schema.contentItems)
    .where(and(gte(schema.contentItems.createdAt, new Date(Date.now() - 42 * 864e5)), sql`${schema.contentItems.status} <> 'rejected'`));
  const usedFacts = new Map<string, number>();
  for (const r of lately) for (const f of r.o?.facts ?? []) usedFacts.set(f, (usedFacts.get(f) ?? 0) + 1);
  const freshFirst = (arr: string[]) => [...arr].sort((a, b) => (usedFacts.get(a) ?? 0) - (usedFacts.get(b) ?? 0));
  const bizFacts = freshFirst(await postReadyFacts("spain-business-formation.md"));
  const companyFacts = freshFirst([...(await postReadyFacts("about-rino.md")), ...(await postReadyFacts("spain-properties.md")), ...(await postReadyFacts("dubai-properties.md"))]);
  // Market-insight candidates: facts with a market figure (million, %, €, EU market…), least used first.
  const numberFacts = [...bizFacts, ...companyFacts].filter((f) => /\d/.test(f) && /(million|billion|%|€|\$|\bEU\b|market|GDP|population)/i.test(f)).sort((a, b) => (usedFacts.get(a) ?? 0) - (usedFacts.get(b) ?? 0) || Number(/million/i.test(b)) - Number(/million/i.test(a)));
  const pillar = (k: Kind) => brand.pillars.find((p) => pillarKind(p.name) === k);
  const pillarFor = (k: Kind) => pillar(k)?.name ?? k;
  const pillarWhy = (k: Kind) => {
    const pr = brand.priorities.findIndex((p) => priorityKind(p) === k);
    const p = pillar(k);
    return [pr >= 0 ? `Priority ${pr + 1}: ${brand.priorities[pr]}` : null, p ? `pillar “${p.name}” (${p.target}%)` : null, p && best === p.name ? "best results last month" : null].filter(Boolean).join(" · ");
  };

  const items: PlannedItem[] = [];
  const problems: string[] = [];
  let bizIdx = 0, compIdx = 0, insIdx = 0, n = await usedTrackingNumber(weekStart);
  const ordered = [...s].sort((a, b) => a.day - b.day || a.time.localeCompare(b.time));
  for (const slot of ordered) {
    const [hh, mm] = slot.time.split(":").map(Number);
    const at = new TZDate(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + slot.day, hh, mm, 0, tz);
    const base = { planWeek: ymd(weekStart), format: slot.format, platforms: slot.platforms, language: "en", status: "draft", scheduledAt: new Date(at.getTime()), createdBy: "ai" };
    const reel = slot.format === "reel";
    const reelNote = reel ? " · reel: needs a video (auto-made from photos in Step 6, or upload one in Create)" : "";
    n++;
    const code = trackingCode(weekStart, n);

    if (slot.greeting) {
      const g = slot.greeting;
      items.push({ ...base, pillar: pillarFor("company"), listingId: null, trackingCode: code, brief: `Greeting: ${g.text} (${g.name})`,
        why: `${g.name} on ${fmtDay(at)}${g.approx ? " (approx., moon sighting: confirm the day)" : ""}`,
        onImage: { kind: "greeting", template: "greeting", size: "story", headline: g.text, subline: "RINO Invest Group", facts: [] } });
      continue;
    }

    let kind = kinds.get(slot)!;
    let listing = kind === "spain-property" ? spain.shift() : kind === "dubai-property" ? dubai.shift() : undefined;
    if ((kind === "spain-property" || kind === "dubai-property") && !listing) {
      problems.push(`No ${kind === "dubai-property" ? "Dubai listing with a permit number" : "Spain listing"} left for ${ymd(at)}; used company content instead.`);
      kind = "company"; listing = undefined;
    }
    if (kind === "insight" && !numberFacts.length) kind = "company";
    if (kind === "spain-business" && bizFacts.length < (slot.format === "post" ? 3 : 1)) { problems.push("Not enough Spain Business post-ready facts; used company content."); kind = "company"; }
    const size = slot.format === "post" ? "portrait" : "story";
    let onImage: PlannedItem["onImage"];
    let brief: string;
    let why: string;
    if (listing) {
      const tpl = slot.format === "post" ? (kind === "spain-property" ? "listing-carousel" : "listing-hero") : "story-frame";
      onImage = { kind, template: tpl, size, ...(reel ? { media: "auto-reel" as const } : {}) };
      const market = kind === "dubai-property" ? "Dubai" : "Spain";
      brief = `${market} listing: ${listing.title.split(/\s+\|\s+/)[0]} (${listing.area ?? ""})`;
      const added = (listing.raw as { createdAt?: string } | null)?.createdAt;
      const isNew = added && Date.now() - +new Date(added) < 30 * 864e5;
      why = `${isNew ? `New ${market} listing (added ${fmtDay(new Date(added))})` : `${market} listing not posted in the last 4 weeks`}${kind === "dubai-property" ? `, permit ${listing.permitNumber}` : ""} · ${pillarWhy(kind)}`;
    } else if (kind === "spain-business") {
      if (slot.format === "post") {
        const pts = [0, 1, 2].map((i) => bizFacts[(bizIdx + i) % bizFacts.length]); bizIdx += 3;
        onImage = { kind, template: "tip-list", size, headline: "3 things to know before opening a company in Spain", subline: "Spain Business Formation", facts: pts };
        brief = "Spain Business Formation: 3 things to know before opening a company in Spain";
      } else {
        const f = bizFacts[bizIdx++ % bizFacts.length];
        onImage = { kind, template: "tip-card", size, headline: "Spain Business Formation", facts: [f], source: "spain.rinoinvest.com", ...(reel ? { media: "auto-reel" as const } : {}) };
        brief = `Spain Business Formation tip: ${f}`;
      }
      why = pillarWhy(kind);
    } else if (kind === "insight") {
      const f = numberFacts[insIdx++ % numberFacts.length];
      const big = (f.match(/[€$]?\d[\d,.]*\+?(?:\s?(?:million|%|bn|billion))?/i) ?? [""])[0];
      onImage = { kind, template: "market-insight", size, headline: "Why Spain", bigNumber: big, facts: [f], source: "spain.rinoinvest.com", ...(reel ? { media: "auto-reel" as const } : {}) };
      brief = `Market insight: ${f}`;
      why = pillarWhy(kind);
    } else {
      const f = companyFacts[compIdx++ % Math.max(companyFacts.length, 1)] ?? "Offices in Dubai and Málaga";
      onImage = { kind: "company", template: "tip-card", size, headline: "RINO Invest Group", facts: [f], ...(reel ? { media: "auto-reel" as const } : {}) };
      brief = `Company: ${f}`;
      why = pillarWhy("company");
    }
    items.push({ ...base, pillar: pillarFor(kind), listingId: listing?.id ?? null, trackingCode: code, onImage, brief, why: `${why}${reelNote}` });
  }
  return { items, problems };
}
