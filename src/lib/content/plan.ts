// Weekly planner. Deterministic (no AI): slots come from Settings → Brand (frequency, pillars, priorities, best times).
// What goes on each image comes only from listing data or content/knowledge "Post-ready facts" (rule 2).
import { TZDate } from "@date-fns/tz";
import { and, desc, eq, gte, isNotNull, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Brand } from "@/lib/brand";
import { TZ } from "@/lib/env";
import { postReadyFacts } from "./knowledge";
import { trackingCode } from "./tracking";

/** Highest item number already used in that week's tracking codes (TK-yyww-nn), so new codes never collide. */
export async function usedTrackingNumber(weekStart: Date) {
  const prefix = trackingCode(weekStart, 0).slice(0, -2);
  const rows = await db.select({ code: schema.contentItems.trackingCode }).from(schema.contentItems)
    .where(sql`${schema.contentItems.trackingCode} like ${prefix + "%"}`);
  return rows.reduce((m, r) => Math.max(m, Number(r.code?.slice(prefix.length)) || 0), 0);
}

export type Kind = "spain-business" | "spain-property" | "dubai-property" | "insight" | "company";
type Slot = { format: "post" | "story"; platforms: string[]; day: number; time: string };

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

/** Spreads n items over 7 days as evenly as possible. */
const spread = (n: number, offset = 0) => Array.from({ length: n }, (_, i) => (Math.floor((i * 7) / Math.max(n, 1)) + offset) % 7);

function slots(brand: Brand): Slot[] {
  const igPosts = brand.frequency.instagram.post + brand.frequency.instagram.carousel;
  const fbPosts = brand.frequency.facebook.post + brand.frequency.facebook.carousel;
  const stories = brand.frequency.instagram.story;
  const times = brand.bestTimes.instagram.length ? brand.bestTimes.instagram : ["12:00", "19:30"];
  const out: Slot[] = [];
  // Feed posts: the first `fbPosts` of them also go to Facebook (same creative, Facebook caption).
  const postDays = spread(Math.max(igPosts, fbPosts));
  postDays.forEach((day, i) => out.push({
    format: "post", day, time: times[i % times.length],
    platforms: [...(i < igPosts ? ["instagram"] : []), ...(i < fbPosts ? ["facebook"] : [])],
  }));
  // Stories go on days without a post where possible.
  const free = [0, 1, 2, 3, 4, 5, 6].filter((d) => !postDays.includes(d));
  const storyDays = stories <= free.length ? Array.from({ length: stories }, (_, i) => free[Math.floor((i * free.length) / stories)]) : spread(stories, 1);
  storyDays.forEach((day, i) => out.push({ format: "story", day, time: times[(i + 1) % times.length], platforms: ["instagram"] }));
  return out;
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

export type PlannedItem = typeof schema.contentItems.$inferInsert;

/** Builds (but doesn't save) next week's items. */
export async function buildWeekPlan(brand: Brand, weekStart: Date) {
  const tz = TZ();
  const s = slots(brand);
  const pool = allocate(brand, s.length);
  // Feed posts get one of each kind in management's priority order first; stories take the rest
  // (stories prefer kinds with photos).
  const order = [...new Set([...brand.priorities.map(priorityKind), "spain-business", "spain-property", "dubai-property", "insight", "company"] as Kind[])];
  const take = (k: Kind) => { const i = pool.indexOf(k); if (i < 0) return null; pool.splice(i, 1); return k; };
  const posts = s.filter((x) => x.format === "post");
  const stories = s.filter((x) => x.format === "story");
  const kinds = new Map<Slot, Kind>();
  const takeFirst = (prefs: Kind[]) => { for (const k of prefs) if (take(k)) return k; return pool.shift() ?? "company"; };
  for (const slot of posts) {
    kinds.set(slot, takeFirst(order));
    order.push(order.shift()!); // rotate so the next post starts with the next priority
  }
  const storyPref: Kind[] = ["spain-property", "dubai-property", "company", "spain-business", "insight"];
  for (const slot of stories) kinds.set(slot, takeFirst(storyPref));

  // Sources: listings (not used in the last 4 weeks) and knowledge facts.
  const recent = await db.select({ id: schema.contentItems.listingId }).from(schema.contentItems)
    .where(and(isNotNull(schema.contentItems.listingId), gte(schema.contentItems.createdAt, new Date(Date.now() - 28 * 864e5))));
  const used = new Set(recent.map((r) => r.id));
  const pickListings = async (market: "spain" | "dubai", n: number) => {
    const rows = await db.select().from(schema.listingsCache).where(and(
      eq(schema.listingsCache.market, market), sql`${schema.listingsCache.status} like 'approved%'`, isNotNull(schema.listingsCache.price),
      sql`jsonb_array_length(${schema.listingsCache.photos}) >= 4`,
      ...(market === "dubai" ? [isNotNull(schema.listingsCache.permitNumber)] : []), // rule 3: Dubai only with a permit number
    )).orderBy(desc(sql`raw->>'updatedAt'`)).limit(n + used.size);
    return rows.filter((r) => !used.has(r.id)).slice(0, n);
  };
  const need = (k: Kind) => [...kinds.values()].filter((x) => x === k).length;
  const spain = await pickListings("spain", need("spain-property"));
  const dubai = await pickListings("dubai", need("dubai-property"));
  const bizFacts = await postReadyFacts("spain-business-formation.md");
  const companyFacts = [...(await postReadyFacts("about-rino.md")), ...(await postReadyFacts("spain-properties.md")), ...(await postReadyFacts("dubai-properties.md"))];
  // Market-insight candidates: facts with a number; market-size facts ("million") first.
  const numberFacts = [...bizFacts, ...companyFacts].filter((f) => /\d/.test(f)).sort((a, b) => Number(/million/i.test(b)) - Number(/million/i.test(a)));
  const pillarFor = (k: Kind) => brand.pillars.find((p) => pillarKind(p.name) === k)?.name ?? k;

  const items: PlannedItem[] = [];
  const problems: string[] = [];
  let bizIdx = 0, compIdx = 0, n = await usedTrackingNumber(weekStart);
  const ordered = [...kinds.entries()].sort((a, b) => a[0].day - b[0].day || a[0].time.localeCompare(b[0].time));
  for (const [slot, kind0] of ordered) {
    let kind = kind0;
    const [hh, mm] = slot.time.split(":").map(Number);
    const at = new TZDate(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + slot.day, hh, mm, 0, tz);
    const base = { planWeek: ymd(weekStart), format: slot.format, platforms: slot.platforms, language: "en", status: "draft", scheduledAt: new Date(at.getTime()), createdBy: "ai" };
    let listing = kind === "spain-property" ? spain.shift() : kind === "dubai-property" ? dubai.shift() : undefined;
    if ((kind === "spain-property" || kind === "dubai-property") && !listing) {
      problems.push(`No ${kind === "dubai-property" ? "Dubai listing with a permit number" : "Spain listing"} left for ${ymd(at)}; used company content instead.`);
      kind = "company"; listing = undefined;
    }
    if (kind === "insight" && !numberFacts.length) kind = "company";
    if (kind === "spain-business" && bizFacts.length < (slot.format === "post" ? 3 : 1)) { problems.push("Not enough Spain Business post-ready facts; used company content."); kind = "company"; }
    n++;
    const code = trackingCode(weekStart, n);
    let onImage: PlannedItem["onImage"];
    let brief: string;
    if (listing) {
      const tpl = slot.format === "story" ? "story-frame" : kind === "spain-property" ? "listing-carousel" : "listing-hero";
      onImage = { kind, template: tpl, size: slot.format === "story" ? "story" : "portrait" };
      brief = `${kind === "dubai-property" ? "Dubai" : "Spain"} listing: ${listing.title} (${listing.area ?? ""})`;
    } else if (kind === "spain-business") {
      if (slot.format === "post") {
        const pts = [0, 1, 2].map((i) => bizFacts[(bizIdx + i) % bizFacts.length]); bizIdx += 3;
        onImage = { kind, template: "tip-list", size: "portrait", headline: "3 things to know before opening a company in Spain", subline: "Spain Business Formation", facts: pts };
        brief = "Spain Business Formation: 3 things to know before opening a company in Spain";
      } else {
        const f = bizFacts[bizIdx++ % bizFacts.length];
        onImage = { kind, template: "tip-card", size: "story", headline: "Spain Business Formation", facts: [f], source: "spain.rinoinvest.com" };
        brief = `Spain Business Formation tip: ${f}`;
      }
    } else if (kind === "insight") {
      const f = numberFacts[0];
      const big = (f.match(/[€$]?\d[\d,.]*\+?(?:\s?(?:million|%|bn|billion))?/i) ?? [""])[0];
      onImage = { kind, template: "market-insight", size: slot.format === "story" ? "story" : "portrait", headline: "Why Spain", bigNumber: big, facts: [f], source: "spain.rinoinvest.com" };
      brief = `Market insight: ${f}`;
    } else {
      const f = companyFacts[compIdx++ % Math.max(companyFacts.length, 1)] ?? "Offices in Dubai and Málaga";
      onImage = { kind: "company", template: "tip-card", size: slot.format === "story" ? "story" : "portrait", headline: "RINO Invest Group", facts: [f] };
      brief = `Company: ${f}`;
    }
    items.push({ ...base, pillar: pillarFor(kind), listingId: listing?.id ?? null, trackingCode: code, onImage, brief });
  }
  return { items, problems };
}
