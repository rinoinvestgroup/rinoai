// Caption writer. AI first (src/lib/ai: model chain), templates if no AI answers. Either way the permit number,
// tracking code and links are added here by code, never by the model, and the same checker runs afterwards.
import { z } from "zod";
import { db, schema } from "@/db";
import { eq, desc } from "drizzle-orm";
import type { Brand } from "@/lib/brand";
import { generateJson } from "@/lib/ai";
import { readKnowledge, stripSource } from "./knowledge";
import { utmLink, whatsappLink } from "./tracking";
import { templateCaptions } from "./template-captions";

type Item = typeof schema.contentItems.$inferSelect;
type Listing = typeof schema.listingsCache.$inferSelect;
export type CaptionPlatform = "instagram" | "facebook" | "linkedin" | "tiktok" | "youtube";

/** Raw caption text per platform, before code adds links, codes and the permit. */
export type Draft = {
  instagram: string; facebook: string; linkedin: string; tiktok: string;
  youtube_title: string; youtube_description: string; instagram_ar: string;
  hashtags: string[]; youtube_tags: string[]; cta: string; hook: string;
};

const DraftSchema = z.object({
  instagram: z.string().describe("Instagram caption without hashtags; empty string if Instagram isn't selected"),
  facebook: z.string().describe("Facebook caption without hashtags; empty string if not selected"),
  linkedin: z.string().describe("LinkedIn company page post, professional tone, without hashtags; empty string if not selected"),
  tiktok: z.string().describe("TikTok caption, under 300 characters, without hashtags; empty string if not selected"),
  youtube_title: z.string().describe("YouTube title, under 90 characters; empty string if YouTube isn't selected"),
  youtube_description: z.string().describe("YouTube description; empty string if not selected"),
  instagram_ar: z.string().describe("Arabic Instagram caption written natively (not word-for-word), without hashtags; empty string if not asked"),
  hashtags: z.array(z.string()).describe("Hashtags without the # sign, most relevant first (max 15)"),
  youtube_tags: z.array(z.string()).describe("YouTube tags (max 10); empty if YouTube isn't selected"),
  cta: z.string().describe("The call to action used, one short sentence"),
  hook: z.string().describe("The opening hook: the first line that makes people stop scrolling, under 80 characters, no facts that aren't in the data"),
});

/** Everything a caption may state as fact for this item. Also used by the checker. */
export function itemFacts(item: Item, listing: Listing | null) {
  const facts: Record<string, unknown> = {};
  if (listing) {
    facts.listing = {
      title: listing.title, area: listing.area, type: listing.type, bedrooms: listing.bedrooms,
      size: listing.sizeSqm ? `${listing.sizeSqm} m²` : listing.sizeSqft ? `${listing.sizeSqft} sq ft` : null, // bare numbers have no known unit: left out
      price: listing.price ? `${listing.currency} ${Number(listing.price).toLocaleString("en-US")}` : null,
      price_is_starting_price: !!(listing.raw as { priceStarting?: boolean } | null)?.priceStarting,
      handover: listing.handover, payment_plan: listing.paymentPlan,
      status: listing.status, market: listing.market, dld_permit_number: listing.permitNumber,
    };
  }
  if (item.onImage?.facts?.length) facts.approved_facts = item.onImage.facts;
  if (item.onImage?.bigNumber) facts.big_number = item.onImage.bigNumber;
  return facts;
}

/** The website for an item (Spain business site, the listing page, or the market site). */
export function itemSite(item: Item, brand: Brand, listing: Listing | null) {
  if (item.onImage?.kind === "spain-business") return brand.cta.spainBusinessWebsite;
  return listing?.listingUrl ?? (listing?.market === "spain" ? brand.cta.spainWebsite : brand.cta.website) ?? "";
}

/** Links and CTA for an item: UTM links per platform, WhatsApp link + code. */
export function itemLinks(item: Item, brand: Brand, listing: Listing | null) {
  const code = item.trackingCode ?? "";
  const site = itemSite(item, brand, listing);
  return {
    code,
    site,
    link: (platform: string) => (site ? utmLink(site, platform, code) : ""),
    whatsapp: whatsappLink(brand.cta.whatsappNumber, code),
  };
}

export const brandLangs = (brand: Brand, p: string) => (brand.languages as Record<string, string[]>)[p] ?? ["en"];
export const brandTags = (brand: Brand, p: string) => (brand.hashtags as Record<string, string[]>)[p] ?? brand.hashtags.instagram;

function system(brand: Brand, knowledge: string) {
  return [
    "You write social media captions for RINO Invest Group (Dubai and Spain): Spain Business Formation, Spain properties and Dubai properties.",
    `Voice: ${brand.voice}`,
    brand.wordsToUse.length ? `Words to use: ${brand.wordsToUse.join(", ")}` : "",
    `Never use these words or phrases: ${[...brand.wordsToAvoid, "golden visa", "guaranteed", "risk-free", "yield", "ROI"].join(", ")}`,
    "REGULATORY NOTES (must follow):", brand.regulatoryNotes,
    "HARD RULES:",
    "- State only facts given in FACTS or in COMPANY KNOWLEDGE. Never invent prices, sizes, bedrooms, dates, yields, returns, availability, awards, testimonials, people or quotes.",
    "- Every number you write must appear in FACTS or COMPANY KNOWLEDGE. If unsure, leave the number out.",
    "- No claims of returns, yields, ROI, price growth, 'sold', or guarantees. Don't mention residency or visas.",
    "- Don't write hashtags inside the captions; return them in the hashtags list (max 15, include the brand's standard ones).",
    "- Place hashtags only for the item's own city or area (e.g. no Costa del Sol tags on a Madrid listing, no Marbella tags on a Dubai post).",
    "- Don't write links, the DLD permit number or the tracking code; they are added automatically.",
    "- Instagram: 60-150 words, short paragraphs, end with the call to action. Facebook: same facts, slightly more explanatory. LinkedIn: professional, 50-120 words, no emojis. TikTok: one or two short lines. YouTube: a clear title and a 2-4 sentence description.",
    "- Write only the platforms asked for; return an empty string for the others.",
    "- Arabic caption (only if asked): write natively in Modern Standard Arabic suitable for the Gulf, not a word-for-word translation.",
    "COMPANY KNOWLEDGE (the only allowed source of company facts):", knowledge,
  ].filter(Boolean).join("\n");
}

async function knowledgeText() {
  const files = await readKnowledge();
  return files.map((f) => `### ${f.name}\n${f.text.split(/\r?\n/).filter((l) => !/\bTODO\b/.test(l)).map(stripSource).join("\n")}`).join("\n\n").slice(0, 60000);
}

async function aiDraft(item: Item, brand: Brand, listing: Listing | null, wantAr: boolean, reviewerNote?: string) {
  const examples = await db.select({ platform: schema.contentExamples.platform, caption: schema.contentExamples.caption })
    .from(schema.contentExamples).orderBy(desc(schema.contentExamples.createdAt)).limit(8);
  const platforms = item.platforms.map((p) => (p === "youtube" ? "youtube (title + description + tags)" : p));
  const user = [
    `ITEM: ${item.format} for ${platforms.join(", ")} · pillar: ${item.pillar ?? "-"} · brief: ${item.brief ?? "-"}`,
    `TEXT ALREADY ON THE IMAGE: ${JSON.stringify({ headline: item.onImage?.headline, facts: item.onImage?.facts })}`,
    `FACTS: ${JSON.stringify(itemFacts(item, listing))}`,
    `CALL TO ACTION: ${brand.cta.text || "Message us on WhatsApp"}`,
    `Standard hashtags: ${[...new Set(item.platforms.flatMap((p) => brandTags(brand, p)))].join(" ") || "none set"}`,
    wantAr ? "Also write instagram_ar (Arabic)." : "instagram_ar: empty string.",
    item.format === "story" ? "This is a story: captions are short (under 40 words); the image carries the message." : "",
    examples.length ? `STYLE EXAMPLES (copy tone and structure only, never their facts):\n${examples.map((e) => `[${e.platform}] ${e.caption.slice(0, 600)}`).join("\n---\n")}` : "",
    reviewerNote ? `REVIEWER NOTE — rewrite to follow this, keeping every hard rule:\n${reviewerNote}\nPREVIOUS VERSION:\n${JSON.stringify(item.captions)}` : "",
  ].filter(Boolean).join("\n\n");
  // AI_MODEL_ARABIC (optional) picks a different first model when an Arabic caption is needed.
  return generateJson({ task: wantAr ? "arabic" : "captions", schema: DraftSchema, system: system(brand, await knowledgeText()), user });
}

/**
 * Writes captions for every selected platform. Returns the captions with links, tracking code and permit added,
 * plus who wrote them ("openrouter:…", "anthropic:…" or "template") and why AI wasn't used, if it wasn't.
 */
export async function writeItem(item: Item, brand: Brand, opts: { reviewerNote?: string; templateOnly?: boolean } = {}) {
  const listing = item.listingId ? (await db.query.listingsCache.findFirst({ where: eq(schema.listingsCache.id, item.listingId) })) ?? null : null;
  const links = itemLinks(item, brand, listing);
  const has = (p: CaptionPlatform) => item.platforms.includes(p);
  const wantAr = has("instagram") && brandLangs(brand, "instagram").includes("ar");

  let draft: Draft;
  let writer = "template";
  let aiNote: string | null = null;
  const ai = opts.templateOnly ? null : await aiDraft(item, brand, listing, wantAr, opts.reviewerNote);
  if (ai?.ok) { draft = ai.data; writer = ai.writer; }
  else {
    draft = templateCaptions(item, brand, listing);
    aiNote = ai ? `AI not used: ${ai.attempts.join("; ") || "no answer"}` : null;
  }

  // Deterministic additions (never left to the model): links, tracking code, permit number.
  const permit = listing?.market === "dubai" && listing.permitNumber ? `${brand.permit.label} ${listing.permitNumber}` : "";
  const mention = links.code ? `Mention ${links.code} when you message us.` : "";
  const finish = (txt: string, p: CaptionPlatform) => [
    txt.trim(),
    ["facebook", "linkedin", "youtube"].includes(p) && links.site ? links.link(p) : "",
    p === "instagram" || p === "tiktok" ? mention : p === "youtube" || !links.site ? `Ref: ${links.code}` : "",
    permit,
  ].filter(Boolean).join("\n\n");
  const clean = (tags: string[]) => [...new Set(tags.map((h) => h.replace(/^#/, "").replace(/\s+/g, "")).filter(Boolean))];
  const tags = clean([...draft.hashtags, ...item.platforms.flatMap((p) => brandTags(brand, p))]).slice(0, 15);

  const captions: Record<string, string> = {};
  const hashtags: Record<string, string[]> = {};
  if (has("instagram") && draft.instagram.trim()) { captions.instagram = finish(draft.instagram, "instagram"); hashtags.instagram = tags; }
  if (has("facebook") && draft.facebook.trim()) { captions.facebook = finish(draft.facebook, "facebook"); hashtags.facebook = tags.slice(0, 5); }
  if (has("linkedin") && draft.linkedin.trim()) { captions.linkedin = finish(draft.linkedin, "linkedin"); hashtags.linkedin = tags.slice(0, 5); }
  if (has("tiktok") && draft.tiktok.trim()) { captions.tiktok = finish(draft.tiktok, "tiktok"); hashtags.tiktok = tags.slice(0, 6); }
  if (has("youtube") && draft.youtube_description.trim()) {
    captions.youtube_title = draft.youtube_title.trim().slice(0, 100);
    captions.youtube = finish(draft.youtube_description, "youtube");
    hashtags.youtube = clean(draft.youtube_tags.length ? draft.youtube_tags : tags).slice(0, 10);
  }
  if (wantAr && draft.instagram_ar.trim()) captions.instagram_ar = [draft.instagram_ar.trim(), links.code, permit].filter(Boolean).join("\n\n");
  return { captions, hashtags, cta: draft.cta, hook: draft.hook.trim().slice(0, 120) || null, writer, aiNote };
}
