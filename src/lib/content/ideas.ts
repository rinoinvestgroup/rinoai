// Ideas: suggestions for posts. Rules always run (new listings, pillars not covered, upcoming dates, calendar gaps);
// AI adds ideas on top when a provider is set up. Each idea has a key, so dismissed ideas never come back.
import { TZDate } from "@date-fns/tz";
import { z } from "zod";
import { and, desc, gte, inArray, isNotNull, lt, ne, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { getBrand, type Brand } from "@/lib/brand";
import { TZ } from "@/lib/env";
import { generateJson } from "@/lib/ai";
import { platformsFor, type Format } from "@/lib/publish/rules";
import { pillarKind, ymd } from "./plan";

type NewIdea = typeof schema.ideas.$inferInsert;
export { keyDates, type KeyDate } from "./key-dates";
import { keyDates } from "./key-dates";

const dayMs = 864e5;
const fmtDay = (iso: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));

/** Feed platforms the brand posts to (frequency > 0), falling back to Instagram + Facebook. */
function activePlatforms(brand: Brand) {
  const f = brand.frequency as Record<string, { post: number; carousel: number; story: number; reel: number }>;
  const on = Object.entries(f).filter(([, v]) => v.post + v.carousel + v.story + v.reel > 0).map(([k]) => k);
  return on.length ? on : ["instagram", "facebook"];
}
const feedFor = (brand: Brand, format: Format) => activePlatforms(brand).filter((p) => platformsFor(format).includes(p as never));

async function ruleIdeas(brand: Brand, now = new Date()): Promise<NewIdea[]> {
  const out: NewIdea[] = [];
  const tz = TZ();
  const today = ymd(now, tz);
  const in14 = new Date(now.getTime() + 14 * dayMs);
  const pillarName = (k: string) => brand.pillars.find((p) => pillarKind(p.name) === k)?.name ?? null;
  const upcoming = await db.select().from(schema.contentItems)
    .where(and(gte(schema.contentItems.scheduledAt, new Date(now.getTime() - dayMs)), lt(schema.contentItems.scheduledAt, in14), ne(schema.contentItems.status, "rejected")));
  const usedListings = new Set((await db.select({ id: schema.contentItems.listingId }).from(schema.contentItems)
    .where(and(isNotNull(schema.contentItems.listingId), gte(schema.contentItems.createdAt, new Date(now.getTime() - 60 * dayMs))))).map((r) => r.id));

  // 1. New listings (added to rino_be in the last 30 days), not posted yet. Dubai only with a permit (rule 3).
  const since = new Date(now.getTime() - 30 * dayMs).toISOString();
  const fresh = await db.select().from(schema.listingsCache).where(and(
    sql`${schema.listingsCache.status} like 'approved%'`, sql`raw->>'createdAt' >= ${since}`, sql`jsonb_array_length(${schema.listingsCache.photos}) >= 3`,
    sql`(${schema.listingsCache.market} = 'spain' or ${schema.listingsCache.permitNumber} is not null)`,
  )).orderBy(desc(sql`raw->>'createdAt'`)).limit(12);
  for (const l of fresh.filter((x) => !usedListings.has(x.id)).slice(0, 4)) {
    const spain = l.market === "spain";
    out.push({
      key: `listing:${l.id}`, kind: spain ? "spain-property" : "dubai-property", format: "carousel", platforms: feedFor(brand, "carousel"),
      title: `New listing: ${l.title.split(/\s+\|\s+/)[0]}`, brief: `${spain ? "Spain" : "Dubai"} listing${l.area ? ` in ${l.area}` : ""}: real photos, key facts from rino_be.`,
      why: `New ${spain ? "Spain" : "Dubai"} listing${l.area ? ` (${l.area})` : ""}, not posted yet`, pillar: pillarName(spain ? "spain-property" : "dubai-property"), listingId: l.id, source: "rules",
    });
  }

  // 2. Pillars with no item in the next 14 days, in management's priority order.
  const covered = new Set(upcoming.map((i) => i.pillar));
  for (const p of brand.pillars.filter((x) => x.target > 0 && !covered.has(x.name))) {
    const kind = pillarKind(p.name);
    const isBiz = kind === "spain-business";
    out.push({
      key: `pillar:${kind}:${today.slice(0, 7)}`, kind, format: isBiz ? "carousel" : "post", platforms: feedFor(brand, isBiz ? "carousel" : "post"),
      title: isBiz ? "Spain Business Formation tips" : `A ${p.name.toLowerCase()} post`, brief: isBiz ? "3 facts from the Spain Business Formation knowledge file." : `Something for the “${p.name}” pillar.`,
      why: `No “${p.name}” post planned in the next 2 weeks (target ${p.target}%)`, pillar: p.name, source: "rules",
    });
  }

  // 3. Key dates in the next 21 days.
  const until = ymd(new Date(now.getTime() + 21 * dayMs), tz);
  for (const d of (await keyDates()).filter((x) => x.date >= today && x.date <= until)) {
    out.push({
      key: `date:${d.date}:${d.name}`, kind: "date", format: "story", platforms: feedFor(brand, "story").length ? feedFor(brand, "story") : ["instagram"],
      title: d.greeting ? `${d.greeting} greeting` : d.name, brief: d.greeting ? `Branded greeting for ${d.name}.` : `A post around ${d.name}.`,
      why: `${d.name} on ${fmtDay(d.date)}${d.approx ? " (approx., moon sighting)" : ""}`, pillar: pillarName("company"), source: "rules",
    });
  }

  // 4. Calendar gaps: platforms the brand posts to with nothing in the next 7 days.
  const in7 = now.getTime() + 7 * dayMs;
  const week = upcoming.filter((i) => i.scheduledAt && +i.scheduledAt < in7);
  const weekKey = ymd(new TZDate(now, tz), tz);
  for (const p of activePlatforms(brand).filter((p) => !week.some((i) => i.platforms.includes(p)))) {
    out.push({
      key: `gap:${p}:${weekKey}`, kind: "spain-business", format: p === "tiktok" || p === "youtube" ? "reel" : "post", platforms: [p],
      title: `Fill the ${({ instagram: "Instagram", facebook: "Facebook", linkedin: "LinkedIn", tiktok: "TikTok", youtube: "YouTube" } as Record<string, string>)[p] ?? p} gap`, brief: "A Spain Business Formation tip (management's first priority).", why: `Nothing on ${p} in the next 7 days`,
      pillar: pillarName("spain-business"), source: "rules",
    });
  }
  return out;
}

const AiIdeas = z.object({
  ideas: z.array(z.object({
    title: z.string(), brief: z.string(), why: z.string(),
    kind: z.enum(["spain-business", "spain-property", "dubai-property", "insight", "company", "date"]),
    format: z.enum(["post", "carousel", "story", "reel"]),
    listing_id: z.string().describe("id from LISTINGS, or empty string"),
  })),
});

async function aiIdeas(brand: Brand, n: number, topic: string, now = new Date()): Promise<NewIdea[]> {
  const listings = await db.select({ id: schema.listingsCache.id, title: schema.listingsCache.title, area: schema.listingsCache.area, market: schema.listingsCache.market })
    .from(schema.listingsCache).where(and(sql`${schema.listingsCache.status} like 'approved%'`, sql`(${schema.listingsCache.market} = 'spain' or ${schema.listingsCache.permitNumber} is not null)`))
    .orderBy(desc(sql`raw->>'createdAt'`)).limit(30);
  const recent = await db.select({ brief: schema.contentItems.brief }).from(schema.contentItems).orderBy(desc(schema.contentItems.createdAt)).limit(20);
  const dismissed = await db.select({ title: schema.ideas.title }).from(schema.ideas).where(inArray(schema.ideas.status, ["dismissed", "used"])).orderBy(desc(schema.ideas.createdAt)).limit(40);
  const dates = (await keyDates()).filter((d) => d.date >= ymd(now) && d.date <= ymd(new Date(now.getTime() + 30 * dayMs)));
  const r = await generateJson({
    task: "ideas", schema: AiIdeas, maxTokens: 4000,
    system: [
      "You suggest social media post ideas for RINO Invest Group (Spain Business Formation, Spain properties, Dubai properties).",
      `Management's priority order: ${brand.priorities.join(" > ")}. Pillars: ${brand.pillars.map((p) => `${p.name} ${p.target}%`).join(", ")}.`,
      "Ideas are briefs only: never state prices, sizes, dates or numbers that aren't in the data given. Never mention a golden visa, residency by investment, returns or yields.",
      "Dubai property ideas may only use the listings given (they have a permit number).",
    ].join("\n"),
    user: [
      `Suggest ${n} varied ideas${topic ? ` about: ${topic}` : ""}.`,
      `LISTINGS: ${JSON.stringify(listings)}`,
      `KEY DATES: ${JSON.stringify(dates)}`,
      `RECENT POSTS (don't repeat): ${recent.map((x) => x.brief).filter(Boolean).join(" | ")}`,
      dismissed.length ? `ALREADY SUGGESTED (don't repeat): ${dismissed.map((x) => x.title).join(" | ")}` : "",
    ].filter(Boolean).join("\n\n"),
  });
  if (!r.ok) return [];
  const ids = new Set(listings.map((l) => l.id));
  // Property ideas must point at a real listing from the list (rule 2/4); otherwise they're dropped, not reworded.
  return r.data.ideas.filter((i) => !((i.kind === "spain-property" || i.kind === "dubai-property") && !ids.has(i.listing_id))).slice(0, n).map((i) => {
    const listingId = ids.has(i.listing_id) ? i.listing_id : null;
    const kind = i.kind;
    const format = i.format as Format;
    return {
      key: `ai:${i.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 80)}`, kind, format, platforms: feedFor(brand, format).length ? feedFor(brand, format) : ["instagram"],
      title: i.title.slice(0, 120), brief: i.brief.slice(0, 500), why: i.why.slice(0, 200), listingId, source: r.writer,
      pillar: brand.pillars.find((p) => pillarKind(p.name) === kind)?.name ?? null,
    };
  });
}

/** Adds up to n new ideas (rules first, then AI if available). Returns how many were added and who suggested them. */
export async function suggestIdeas(n = 10, topic = "") {
  const brand = await getBrand();
  const rules = topic ? [] : await ruleIdeas(brand);
  const ai = await aiIdeas(brand, Math.max(n - rules.length, 4), topic);
  const all = [...rules, ...ai];
  if (!all.length) return { added: 0, ai: 0 };
  const added = await db.insert(schema.ideas).values(all).onConflictDoNothing({ target: schema.ideas.key }).returning({ id: schema.ideas.id, source: schema.ideas.source });
  return { added: added.length, ai: added.filter((a) => a.source !== "rules").length };
}

/** Next posting slot (Dubai time, one of the platform's best times) at least 30 minutes from now. */
export function nextBestSlot(times: string[], now = new Date(), tz = TZ()) {
  const local = new TZDate(now, tz);
  for (let add = 0; add < 8; add++) {
    for (const t of [...times].sort()) {
      const [h, m] = t.split(":").map(Number);
      const d = new TZDate(local.getFullYear(), local.getMonth(), local.getDate() + add, h, m, 0, tz);
      if (+d > +now + 30 * 60e3) return new Date(+d);
    }
  }
  return new Date(+now + 864e5);
}

/**
 * Turns an idea into the composer's input (same choices the Create page makes when opened from an idea), so
 * "Create draft" is one click. Reels return null: they need a video, so they open in Create instead.
 */
export async function ideaToComposeInput(idea: typeof schema.ideas.$inferSelect, brand: Brand) {
  if (idea.format === "reel" || idea.format === "video") return null;
  if ((idea.kind === "spain-property" || idea.kind === "dubai-property") && !idea.listingId) return null; // pick a real listing in Create
  const { postReadyFacts, postReadyByFile } = await import("./knowledge");
  const { bestTimesFor } = await import("./compose");
  const format = idea.format as "post" | "carousel" | "story";
  const scheduledAt = nextBestSlot(bestTimesFor(brand, idea.platforms[0] ?? "instagram")).toISOString();
  const base = { format, platforms: idea.platforms, brief: idea.brief, scheduledAt };
  if (idea.listingId) return { ...base, source: { type: "listing" as const, listingId: idea.listingId, style: "branded" as const } };
  if (idea.kind === "date") return { ...base, source: { type: "template" as const, kind: "greeting" as const, headline: idea.title.replace(/ greeting$/i, "").slice(0, 90), facts: [] } };
  if (idea.kind === "insight") {
    const f = (await postReadyByFile()).flatMap((x) => x.facts).find((x) => /\d/.test(x));
    if (f) return { ...base, source: { type: "template" as const, kind: "insight" as const, headline: "Why Spain", facts: [f], bigNumber: (f.match(/[€$]?\d[\d,.]*\+?(?:\s?(?:million|%|bn|billion))?/i) ?? [""])[0] || undefined } };
  }
  if (idea.kind === "spain-business") {
    const facts = (await postReadyFacts("spain-business-formation.md")).slice(0, format === "story" ? 1 : 3);
    if (facts.length) return { ...base, source: { type: "template" as const, kind: "spain-business" as const, headline: format === "story" ? "Spain Business Formation" : "3 things to know before opening a company in Spain", facts } };
  }
  const company = [...(await postReadyFacts("about-rino.md")), ...(await postReadyFacts("spain-properties.md")), ...(await postReadyFacts("dubai-properties.md"))];
  return { ...base, source: { type: "template" as const, kind: "company" as const, headline: "RINO Invest Group", facts: company.slice(0, 1) } };
}
