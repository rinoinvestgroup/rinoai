// Compliance checker. Blocking flags make an item impossible to approve (enforced again in the approve action).
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import type { ComplianceResult } from "@/db/schema";
import type { Brand } from "@/lib/brand";
import { readKnowledge, stripSource } from "./knowledge";
import { itemFacts } from "./write";

type Item = typeof schema.contentItems.$inferSelect;
type Flag = ComplianceResult["flags"][number];

const LIMITS = { instagram: 2200, facebook: 63206, instagramHashtags: 30 };
// Phrases that are never allowed (rules 2 and 5), on top of Settings → Brand "words to avoid".
const BANNED = ["golden visa", "guaranteed", "guarantee", "risk-free", "risk free", "roi", "rental yield", "yield", "yields", "high-yield", "tax-free returns", "sold out", "100% satisfaction", "residency by investment"];

/** Knowledge text that may be used as a source: skips "conflict" and "do not say/use" sections. */
async function allowedKnowledge() {
  const files = await readKnowledge();
  return files.map((f) => f.text.split(/^## /m).filter((sec) => !/(⚠|conflict|do not say|don't use|do not use)/i.test(sec.split("\n")[0])).join("\n"))
    .join("\n").split(/\r?\n/).filter((l) => !/\bTODO\b/.test(l)).map(stripSource).join("\n");
}

const normalize = (n: string) => n.replace(/,/g, "").replace(/\.$/, "").replace(/^0+(\d)/, "$1");
const numbersIn = (s: string) => (s.match(/\d[\d,.]*/g) ?? []).map(normalize).filter(Boolean);

export async function checkItem(item: Item, brand: Brand): Promise<ComplianceResult> {
  const flags: Flag[] = [];
  const listing = item.listingId ? (await db.query.listingsCache.findFirst({ where: eq(schema.listingsCache.id, item.listingId) })) ?? null : null;

  // Sources a number may come from.
  const sourceText = [JSON.stringify(itemFacts(item, listing)), await allowedKnowledge(), brand.cta.whatsappNumber, brand.cta.website, brand.cta.spainWebsite, brand.cta.spainBusinessWebsite, item.trackingCode ?? ""].join("\n");
  const sourceNums = new Set(numbersIn(sourceText));
  if (listing?.price) sourceNums.add(normalize(String(Number(listing.price))));

  const numbersChecked: ComplianceResult["numbersChecked"] = [];
  for (const [platform, text] of Object.entries(item.captions ?? {})) {
    const stripped = text.replace(/https?:\/\/\S+/g, " ").replace(/TK-\d{4}-\d{2}/g, " ")
      .replace(new RegExp(`${brand.permit.label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\S+`, "g"), " ");
    for (const n of numbersIn(stripped)) {
      const traced = sourceNums.has(n);
      numbersChecked.push({ value: n, where: platform, traced, source: traced ? "listing / knowledge" : undefined });
      if (!traced) flags.push({ code: "number_untraced", message: `"${n}" in the ${platform} caption isn't in the listing data or knowledge files.`, blocking: true });
    }
    const low = text.toLowerCase();
    for (const w of [...BANNED, ...brand.wordsToAvoid.map((x) => x.toLowerCase())]) {
      if (w && new RegExp(`(^|[^a-z])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z]|$)`).test(low)) {
        flags.push({ code: "banned_phrase", message: `The ${platform} caption uses "${w}".`, blocking: true });
      }
    }
    if (platform === "instagram" && text.length > LIMITS.instagram) flags.push({ code: "too_long", message: `Instagram caption is ${text.length} characters (max ${LIMITS.instagram}).`, blocking: true });
    if (platform === "facebook" && text.length > LIMITS.facebook) flags.push({ code: "too_long", message: "Facebook caption is too long.", blocking: true });
    if (item.trackingCode && !platform.endsWith("_ar") && !text.includes(item.trackingCode) && !text.includes(encodeURIComponent(item.trackingCode))) {
      flags.push({ code: "no_tracking", message: `The ${platform} caption has no tracking code.`, blocking: true });
    }
  }
  for (const p of item.platforms) if (!item.captions?.[p]?.trim()) flags.push({ code: "missing_caption", message: `No ${p} caption yet.`, blocking: true });
  const igTags = item.hashtags?.instagram ?? [];
  if (igTags.length > LIMITS.instagramHashtags) flags.push({ code: "too_many_hashtags", message: `${igTags.length} hashtags (Instagram max ${LIMITS.instagramHashtags}).`, blocking: true });
  if (igTags.some((t) => /golden.?visa/i.test(t))) flags.push({ code: "banned_phrase", message: "A hashtag mentions the golden visa.", blocking: true });

  // Rule 3: Dubai listing posts need the DLD permit number (on the image and in the caption).
  let permitOk: boolean | null = null;
  if (listing?.market === "dubai") {
    permitOk = !!listing.permitNumber && Object.entries(item.captions ?? {}).every(([p, t]) => p.endsWith("_ar") || t.includes(listing.permitNumber!));
    if (!listing.permitNumber) flags.push({ code: "permit_missing", message: `Dubai listing "${listing.title}" has no DLD advertising permit number. It can't be posted.`, blocking: true });
    else if (!permitOk) flags.push({ code: "permit_missing", message: "The DLD permit number is missing from a caption.", blocking: true });
    if (!brand.permit.confirmedByCompliance) flags.push({ code: "permit_unconfirmed", message: "Compliance hasn't confirmed the Dubai permit rules yet (Settings → Brand).", blocking: false });
  }
  if (listing && !/^approved/.test(listing.status ?? "")) flags.push({ code: "listing_not_live", message: `The listing is "${listing.status}" in rino_be, not approved.`, blocking: true });

  // Non-blocking reminders.
  if (item.captions?.instagram_ar) flags.push({ code: "arabic_check", message: "Arabic caption needs a native speaker's check.", blocking: false });
  if (!brand.cta.whatsappNumber) flags.push({ code: "no_whatsapp", message: "No WhatsApp number in Settings → Brand, so there's no click-to-chat link.", blocking: false });

  return { checkedAt: new Date().toISOString(), numbersChecked, permitOk, flags };
}

export const hasBlocking = (c: ComplianceResult | null | undefined) => !c || c.flags.some((f) => f.blocking);
