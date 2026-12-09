// The composer (Create page): one item, any format, any platform. Server-side steps shared by the page's actions
// and scripts: save → make media → write captions (AI chain or templates) → check → send for approval.
// Nothing here publishes. Editing an approved item sends it back for approval (rule 1).
import { TZDate } from "@date-fns/tz";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Brand } from "@/lib/brand";
import { TZ } from "@/lib/env";
import { FORMATS, platformsFor, type Format, type Platform } from "@/lib/publish/rules";
import { pillarKind, usedTrackingNumber, ymd } from "./plan";
import { trackingCode } from "./tracking";
import { renderItem } from "./render";
import { writeItem } from "./write";
import { checkItem } from "./check";
import { logEvent } from "./week";

type Item = typeof schema.contentItems.$inferSelect;

export const TEMPLATE_KINDS = ["spain-business", "insight", "company", "greeting"] as const;

export const ComposeInput = z.object({
  id: z.number().int().positive().optional(),
  format: z.enum(FORMATS),
  platforms: z.array(z.string()).min(1, "Pick at least one platform"),
  source: z.discriminatedUnion("type", [
    z.object({ type: z.literal("listing"), listingId: z.string().min(1), style: z.enum(["branded", "photos"]) }),
    z.object({
      type: z.literal("template"), kind: z.enum(TEMPLATE_KINDS),
      headline: z.string().trim().min(1).max(90), facts: z.array(z.string()).max(5), bigNumber: z.string().max(30).optional(),
    }).refine((t) => t.kind === "greeting" || t.facts.length > 0, "Pick at least one fact"),
    z.object({ type: z.literal("library"), mediaIds: z.array(z.number().int()).min(1, "Pick at least one file") }),
  ]),
  brief: z.string().max(500).default(""),
  // Optional Canva brand template for the image (listing "branded" or template sources). Empty = built-in renderer.
  canva: z.object({ id: z.string().min(1).max(100), title: z.string().max(200) }).nullable().optional(),
  // Reels: optional music (Library audio). Uploaded videos: trim and cover time, in seconds on the original video.
  musicId: z.number().int().positive().nullable().optional(),
  video: z.object({
    trimStart: z.number().min(0).nullable().optional(), trimEnd: z.number().min(0).nullable().optional(), coverAt: z.number().min(0).nullable().optional(),
  }).optional(),
  scheduledAt: z.string().nullable(), // ISO
});
export type ComposeInput = z.infer<typeof ComposeInput>;

/** Default best posting times (Dubai time) for platforms Brand doesn't have yet. */
const DEFAULT_TIMES: Record<string, string[]> = { tiktok: ["19:00", "21:00"], youtube: ["17:00"] };
export const bestTimesFor = (brand: Brand, p: string) => (brand.bestTimes as Record<string, string[]>)[p] ?? DEFAULT_TIMES[p] ?? ["12:00"];

/** Image template + size for a listing/template item in a given format (same choices as the weekly plan). */
function imageSpec(format: Format, src: ComposeInput["source"]): { template: string; size: string } {
  const story = format === "story";
  if (src.type === "listing") return story ? { template: "story-frame", size: "story" } : format === "carousel" ? { template: "listing-carousel", size: "portrait" } : { template: "listing-hero", size: "portrait" };
  if (src.type === "template") {
    if (src.kind === "spain-business" && !story && src.facts.length > 1) return { template: "tip-list", size: "portrait" };
    if (src.kind === "insight") return { template: "market-insight", size: story ? "story" : "portrait" };
    if (src.kind === "greeting") return { template: "greeting", size: story ? "story" : "portrait" };
    return { template: "tip-card", size: story ? "story" : "portrait" };
  }
  return { template: "", size: "" };
}

/** Facts the team may put on a template image: only "Post-ready facts" from content/knowledge (rule 2). */
export function checkFacts(facts: string[], allowed: string[]) {
  const bad = facts.filter((f) => !allowed.includes(f));
  if (bad.length) throw new Error("Facts on images must be picked from the knowledge files.");
}

/** Creates or updates the item from the composer's choices. Returns the saved row. */
export async function saveComposed(input: ComposeInput, brand: Brand, actor: { uid: number }, allowedFacts: string[]): Promise<Item> {
  const platforms = input.platforms.filter((p) => platformsFor(input.format).includes(p as Platform));
  if (!platforms.length) throw new Error("None of the chosen platforms can publish this format.");
  if (input.format === "video" && input.source.type !== "library") throw new Error("Long videos need a video from the Library.");
  // Reels from a listing or from knowledge facts are made automatically (photos/slides → MP4).
  const autoReel = input.format === "reel" && input.source.type !== "library";
  const v = input.video ?? {};
  if (v.trimStart != null && v.trimEnd != null && v.trimEnd - v.trimStart < 3) throw new Error("After trimming, the video must be at least 3 seconds.");
  const src = input.source;
  let listingId: string | null = null;
  let onImage: NonNullable<Item["onImage"]>;
  let pillarK: string;
  if (src.type === "listing") {
    const l = await db.query.listingsCache.findFirst({ where: eq(schema.listingsCache.id, src.listingId) });
    if (!l) throw new Error("Listing not found.");
    if (l.market === "dubai" && !l.permitNumber) throw new Error(`Dubai listing "${l.title}" has no DLD permit number, so it can't be posted.`);
    if (l.market === "dubai" && src.style === "photos") throw new Error("Dubai listings use the branded template so the DLD permit number is on the image.");
    listingId = l.id;
    pillarK = l.market === "dubai" ? "dubai-property" : "spain-property";
    onImage = { kind: pillarK, media: src.style === "photos" ? "listing-photos" : "template", ...imageSpec(input.format, src) };
  } else if (src.type === "template") {
    checkFacts(src.facts, allowedFacts);
    if (src.kind === "insight" && src.bigNumber && !src.facts[0].includes(src.bigNumber.trim())) {
      throw new Error("The big number must be copied from the first fact.");
    }
    pillarK = src.kind === "greeting" ? "company" : src.kind;
    onImage = {
      kind: src.kind, media: "template", ...imageSpec(input.format, src), headline: src.headline, facts: src.facts,
      subline: src.kind === "spain-business" ? "Spain Business Formation" : undefined,
      source: src.kind === "company" || src.kind === "greeting" ? undefined : brand.cta.spainBusinessWebsite.replace(/^https?:\/\//, ""),
      bigNumber: src.kind === "insight" ? src.bigNumber : undefined,
    };
  } else {
    pillarK = "company";
    onImage = { kind: "upload", media: "library", mediaIds: src.mediaIds };
  }
  if (autoReel) onImage = { ...onImage, media: "auto-reel", template: undefined, size: "story" };
  if (input.format === "reel" && input.musicId) onImage = { ...onImage, musicId: input.musicId };
  if (src.type === "library" && (input.format === "reel" || input.format === "video")) {
    onImage = { ...onImage, trimStart: v.trimStart ?? undefined, trimEnd: v.trimEnd ?? undefined, coverAt: v.coverAt ?? undefined };
  }
  const useCanva = !autoReel && input.canva && ((src.type === "listing" && src.style === "branded") || src.type === "template");
  if (useCanva) onImage = { ...onImage, canvaTemplateId: input.canva!.id, canvaTemplateTitle: input.canva!.title };
  const pillar = brand.pillars.find((p) => pillarKind(p.name) === pillarK)?.name ?? null;
  const scheduledAt = input.scheduledAt ? new Date(input.scheduledAt) : null;
  if (scheduledAt && Number.isNaN(+scheduledAt)) throw new Error("The schedule time isn't valid.");

  // Notes for the writer, or a short description so lists (Dashboard, Calendar) show what the item is.
  let brief = input.brief.trim();
  if (!brief) {
    if (src.type === "listing") {
      const l = await db.query.listingsCache.findFirst({ where: eq(schema.listingsCache.id, src.listingId) });
      brief = `${l?.market === "dubai" ? "Dubai" : "Spain"} listing: ${l?.title.split(/\s+\|\s+/)[0] ?? ""}${l?.area ? ` (${l.area})` : ""}`;
    } else if (src.type === "template") brief = `${src.kind === "spain-business" ? "Spain Business Formation: " : src.kind === "greeting" ? "Greeting: " : ""}${src.headline}`;
    else brief = "Our own photo/video from the Library";
  }
  const fields = { format: input.format, platforms, listingId, onImage, pillar, brief, scheduledAt, updatedAt: new Date() };
  if (input.id) {
    const prev = await db.query.contentItems.findFirst({ where: eq(schema.contentItems.id, input.id) });
    if (!prev) throw new Error("Item not found.");
    if (["publishing", "published"].includes(prev.status)) throw new Error("This item is already published and can't be changed.");
    const reApprove = ["approved", "scheduled"].includes(prev.status);
    const [row] = await db.update(schema.contentItems).set({
      ...fields,
      ...(reApprove ? { status: "needs_review", approvedBy: null, approvedAt: null } : {}),
    }).where(eq(schema.contentItems.id, input.id)).returning();
    await logEvent(row.id, String(actor.uid), "edited", reApprove ? { note: "changed after approval: needs approval again" } : undefined);
    return row;
  }
  // New item: tracking code from the week it's scheduled in.
  const tz = TZ();
  const at = new TZDate(scheduledAt ?? new Date(), tz);
  const monday = new TZDate(at.getFullYear(), at.getMonth(), at.getDate() - ((at.getDay() + 6) % 7), 0, 0, 0, tz);
  const code = trackingCode(monday, (await usedTrackingNumber(monday)) + 1);
  const [row] = await db.insert(schema.contentItems).values({
    ...fields, planWeek: ymd(monday), language: "en", status: "draft", trackingCode: code, createdBy: String(actor.uid),
  }).returning();
  await logEvent(row.id, String(actor.uid), "created", { via: "composer" });
  return row;
}

/** Makes the item's images (or attaches its photos/videos). */
export async function makeMedia(item: Item, brand: Brand) {
  return renderItem(item, brand);
}

/** Writes captions for every selected platform and checks them. */
export async function writeAndCheck(item: Item, brand: Brand, opts: { templateOnly?: boolean } = {}) {
  const w = await writeItem(item, brand, { templateOnly: opts.templateOnly });
  let [row] = await db.update(schema.contentItems).set({ captions: w.captions, hashtags: w.hashtags, cta: w.cta, hook: w.hook, writtenBy: w.writer, updatedAt: new Date() })
    .where(eq(schema.contentItems.id, item.id)).returning();
  await logEvent(item.id, "ai", "generated", { writer: w.writer });
  row = await recheck(row, brand, w.aiNote);
  return { item: row, aiNote: w.aiNote };
}

/** Re-runs the compliance checker and stores the result. */
export async function recheck(item: Item, brand: Brand, aiNote?: string | null) {
  const compliance = await checkItem(item, brand);
  if (aiNote) compliance.flags.push({ code: "ai_fallback", message: `Template captions. ${aiNote.slice(0, 300)}`, blocking: false });
  const [row] = await db.update(schema.contentItems).set({ compliance, updatedAt: new Date() }).where(eq(schema.contentItems.id, item.id)).returning();
  return row;
}

/** Saves caption edits made by a person. Marks the writer as edited and sends approved items back for approval. */
export async function saveCaptions(item: Item, captions: Record<string, string>, hashtags: Record<string, string[]>, brand: Brand, uid: number) {
  const allowed = new Set([...item.platforms, "youtube_title", "instagram_ar"]);
  const clean = Object.fromEntries(Object.entries(captions).filter(([k, v]) => allowed.has(k) && typeof v === "string").map(([k, v]) => [k, v.slice(0, 6000)]));
  const tags = Object.fromEntries(Object.entries(hashtags).filter(([k]) => allowed.has(k)).map(([k, v]) => [k, v.map((t) => t.replace(/^#/, "").replace(/\s+/g, "")).filter(Boolean).slice(0, 30)]));
  const changed = JSON.stringify(clean) !== JSON.stringify(item.captions) || JSON.stringify(tags) !== JSON.stringify(item.hashtags);
  if (!changed) return recheck(item, brand);
  const reApprove = ["approved", "scheduled"].includes(item.status);
  const writer = item.writtenBy && !item.writtenBy.endsWith("+ edited") ? `${item.writtenBy} + edited` : item.writtenBy ?? "edited";
  const [row] = await db.update(schema.contentItems).set({
    captions: clean, hashtags: tags, writtenBy: writer, updatedAt: new Date(),
    ...(reApprove ? { status: "needs_review", approvedBy: null, approvedAt: null } : {}),
  }).where(eq(schema.contentItems.id, item.id)).returning();
  await logEvent(item.id, String(uid), "edited", { captions: true, previous: item.captions });
  return recheck(row, brand);
}

/** Draft → waiting for approval. Needs captions for every platform and a time. Blocking flags stay visible to the approver (who can't approve until fixed). */
export async function submitForApproval(item: Item, brand: Brand, uid: number) {
  const row = await recheck(item, brand);
  const missing = row.platforms.filter((p) => !row.captions?.[p]?.trim());
  if (missing.length) throw new Error(`Write the captions first (missing: ${missing.join(", ")}).`);
  if (!row.scheduledAt) throw new Error("Pick a time first.");
  const assets = await db.select({ id: schema.contentAssets.id }).from(schema.contentAssets).where(eq(schema.contentAssets.itemId, row.id)).limit(1);
  if (!assets.length) throw new Error("Make the image (or pick media) first.");
  if (["approved", "scheduled", "publishing", "published"].includes(row.status)) return row;
  const [out] = await db.update(schema.contentItems).set({ status: "needs_review", updatedAt: new Date() })
    .where(and(eq(schema.contentItems.id, row.id))).returning();
  await logEvent(row.id, String(uid), "submitted");
  return out;
}
