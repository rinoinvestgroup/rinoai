// Caption writer (Claude). Writes captions + hashtags only; text on the image comes from data (see plan.ts).
import { z } from "zod";
import { db, schema } from "@/db";
import { eq, desc } from "drizzle-orm";
import type { Brand } from "@/lib/brand";
import { claudeJson } from "@/lib/integrations/claude";
import { readKnowledge, stripSource } from "./knowledge";
import { utmLink, whatsappLink } from "./tracking";

type Item = typeof schema.contentItems.$inferSelect;
type Listing = typeof schema.listingsCache.$inferSelect;

const CaptionSchema = z.object({
  instagram: z.string().describe("Instagram caption, without hashtags"),
  facebook: z.string().describe("Facebook caption, without hashtags; empty string if not needed"),
  instagram_ar: z.string().describe("Arabic Instagram caption written natively (not word-for-word), without hashtags; empty string if not needed"),
  hashtags: z.array(z.string()).describe("Hashtags without the # sign, most relevant first"),
  cta: z.string().describe("The call to action used, one short sentence"),
});

/** Everything the writer may state as fact for this item. Also used by the checker. */
export function itemFacts(item: Item, listing: Listing | null) {
  const facts: Record<string, unknown> = {};
  if (listing) {
    facts.listing = {
      title: listing.title, area: listing.area, type: listing.type, bedrooms: listing.bedrooms,
      size: listing.sizeSqm ? `${listing.sizeSqm} m²` : listing.sizeSqft ? `${listing.sizeSqft} sq ft` : null, // bare numbers have no known unit: left out
      price: listing.price ? `${listing.currency} ${Number(listing.price).toLocaleString("en-US")}` : null,
      price_is_starting_price: !!(listing.raw as { priceStarting?: boolean } | null)?.priceStarting,
      status: listing.status, market: listing.market, dld_permit_number: listing.permitNumber,
    };
  }
  if (item.onImage?.facts?.length) facts.approved_facts = item.onImage.facts;
  if (item.onImage?.bigNumber) facts.big_number = item.onImage.bigNumber;
  return facts;
}

/** Links and CTA for an item (UTM links for Facebook, WhatsApp link + code for Instagram). */
export function itemLinks(item: Item, brand: Brand, listing: Listing | null) {
  const code = item.trackingCode ?? "";
  const kind = item.onImage?.kind;
  const site = kind === "spain-business" ? brand.cta.spainBusinessWebsite
    : listing?.listingUrl ?? (listing?.market === "spain" ? brand.cta.spainWebsite : brand.cta.website) ?? "";
  return {
    code,
    website: site ? utmLink(site, "facebook", code) : "",
    whatsapp: whatsappLink(brand.cta.whatsappNumber, code),
  };
}

function system(brand: Brand, knowledge: string) {
  return [
    "You write social media captions for RINO Invest Group (Dubai and Spain): Spain Business Formation, Spain properties and Dubai properties.",
    `Voice: ${brand.voice}`,
    brand.wordsToUse.length ? `Words to use: ${brand.wordsToUse.join(", ")}` : "",
    `Never use these words or phrases: ${[...brand.wordsToAvoid, "golden visa", "guaranteed", "risk-free"].join(", ")}`,
    "REGULATORY NOTES (must follow):", brand.regulatoryNotes,
    "HARD RULES:",
    "- State only facts given in FACTS or in COMPANY KNOWLEDGE. Never invent prices, sizes, bedrooms, dates, yields, returns, availability, awards, testimonials, people or quotes.",
    "- Every number you write must appear in FACTS or COMPANY KNOWLEDGE. If unsure, leave the number out.",
    "- No claims of returns, yields, ROI, price growth, 'sold', or guarantees. Don't mention residency or visas.",
    "- Don't write hashtags inside the captions; return them in the hashtags list (max 15, include the brand's standard ones).",
    "- Don't write the DLD permit number or the tracking code; they are added automatically.",
    "- Instagram: 60-150 words, short paragraphs, end with the call to action. Facebook: same facts, slightly more explanatory, end with the call to action.",
    "- Arabic caption (only if asked): write natively in Modern Standard Arabic suitable for the Gulf, not a word-for-word translation.",
    "COMPANY KNOWLEDGE (the only allowed source of company facts):", knowledge,
  ].filter(Boolean).join("\n");
}

async function knowledgeText() {
  const files = await readKnowledge();
  // Only facts with sources; drop TODO lines and the 'do not say' lists stay in (they are rules).
  return files.map((f) => `### ${f.name}\n${f.text.split(/\r?\n/).filter((l) => !/\bTODO\b/.test(l)).map(stripSource).join("\n")}`).join("\n\n").slice(0, 60000);
}

export async function writeItem(item: Item, brand: Brand, opts: { reviewerNote?: string } = {}) {
  const listing = item.listingId ? (await db.query.listingsCache.findFirst({ where: eq(schema.listingsCache.id, item.listingId) })) ?? null : null;
  const links = itemLinks(item, brand, listing);
  const wantFb = item.platforms.includes("facebook");
  const wantAr = item.platforms.includes("instagram") && brand.languages.instagram.includes("ar");
  const examples = await db.select({ platform: schema.contentExamples.platform, caption: schema.contentExamples.caption })
    .from(schema.contentExamples).orderBy(desc(schema.contentExamples.createdAt)).limit(8);
  const user = [
    `ITEM: ${item.format} for ${item.platforms.join(" + ")} · pillar: ${item.pillar} · brief: ${item.brief}`,
    `TEXT ALREADY ON THE IMAGE: ${JSON.stringify({ headline: item.onImage?.headline, facts: item.onImage?.facts })}`,
    `FACTS: ${JSON.stringify(itemFacts(item, listing))}`,
    `CALL TO ACTION: ${brand.cta.text || "Message us on WhatsApp"}${links.whatsapp ? " (WhatsApp)" : ""}. Facebook link to include at the end: ${links.website || "none"}`,
    `Standard hashtags: ${[...brand.hashtags.instagram, ...brand.hashtags.facebook].join(" ") || "none set"}`,
    `Write: instagram caption${wantFb ? ", facebook caption" : " (facebook: empty string)"}${wantAr ? ", instagram_ar (Arabic)" : " (instagram_ar: empty string)"}.`,
    item.format === "story" ? "This is a story: captions are short (under 40 words); the image carries the message." : "",
    examples.length ? `STYLE EXAMPLES (copy tone and structure only, never their facts):\n${examples.map((e) => `[${e.platform}] ${e.caption.slice(0, 600)}`).join("\n---\n")}` : "",
    opts.reviewerNote ? `REVIEWER NOTE — rewrite to follow this, keeping every hard rule:\n${opts.reviewerNote}\nPREVIOUS VERSION:\n${JSON.stringify(item.captions)}` : "",
  ].filter(Boolean).join("\n\n");

  const out = await claudeJson({ schema: CaptionSchema, system: system(brand, await knowledgeText()), user, effort: "medium" });

  // Deterministic additions (never left to the model): permit number and tracking code.
  const permit = listing?.market === "dubai" && listing.permitNumber ? `${brand.permit.label} ${listing.permitNumber}` : "";
  const tail = (txt: string, platform: "instagram" | "facebook") => [
    txt.trim(),
    platform === "facebook" && links.website && !txt.includes(links.website) ? links.website : "",
    platform === "instagram" ? `Mention ${links.code} when you message us.` : "",
    permit,
  ].filter(Boolean).join("\n\n");
  const tags = [...new Set(out.hashtags.map((h) => h.replace(/^#/, "").replace(/\s+/g, "")).filter(Boolean))].slice(0, 15);
  const captions: Record<string, string> = { instagram: tail(out.instagram, "instagram") };
  if (wantFb && out.facebook.trim()) captions.facebook = tail(out.facebook, "facebook");
  if (wantAr && out.instagram_ar.trim()) captions.instagram_ar = [out.instagram_ar.trim(), links.code, permit].filter(Boolean).join("\n\n");
  return { captions, hashtags: { instagram: tags, facebook: tags.slice(0, 5) }, cta: out.cta };
}
