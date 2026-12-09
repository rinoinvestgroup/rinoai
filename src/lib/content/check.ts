// Compliance checker. Blocking flags make an item impossible to approve (enforced again in the approve action).
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import type { ComplianceResult } from "@/db/schema";
import type { Brand } from "@/lib/brand";
import { readKnowledge, stripSource } from "./knowledge";
import { itemFacts } from "./write";
import { checkMedia, type Format, type Platform } from "@/lib/publish/rules";

type Item = typeof schema.contentItems.$inferSelect;
type Flag = ComplianceResult["flags"][number];

// Caption limits per platform (characters). youtube = description; youtube_title max 100.
const LIMITS: Record<string, number> = { instagram: 2200, facebook: 63206, linkedin: 3000, tiktok: 2200, youtube: 5000, youtube_title: 100, instagram_ar: 2200 };
const IG_HASHTAGS = 30;
/** Caption keys that are not a full caption (no code/permit expected). */
const partial = (k: string) => k.endsWith("_ar") || k.endsWith("_title");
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
    if (LIMITS[platform] && text.length > LIMITS[platform]) flags.push({ code: "too_long", message: `The ${platform.replace("_", " ")} is ${text.length} characters (max ${LIMITS[platform]}).`, blocking: true });
    if (item.trackingCode && !partial(platform) && !text.includes(item.trackingCode) && !text.includes(encodeURIComponent(item.trackingCode))) {
      flags.push({ code: "no_tracking", message: `The ${platform} caption has no tracking code.`, blocking: true });
    }
  }
  // Numbers printed on the image (headline/subline typed in Create) must come from the sources too. "3 things…" over 3 facts is fine.
  for (const where of [item.onImage?.headline, item.onImage?.subline]) {
    for (const n of numbersIn(where ?? "")) {
      if (!sourceNums.has(n) && Number(n) !== (item.onImage?.facts?.length ?? -1)) {
        flags.push({ code: "number_untraced", message: `"${n}" on the image isn't in the listing data or knowledge files.`, blocking: true });
      }
    }
  }
  for (const p of item.platforms) if (!item.captions?.[p]?.trim()) flags.push({ code: "missing_caption", message: `No ${p} caption yet.`, blocking: true });
  if (item.platforms.includes("youtube") && !item.captions?.youtube_title?.trim()) flags.push({ code: "missing_caption", message: "No YouTube title yet.", blocking: true });
  const igTags = item.hashtags?.instagram ?? [];
  if (igTags.length > IG_HASHTAGS) flags.push({ code: "too_many_hashtags", message: `${igTags.length} hashtags (Instagram max ${IG_HASHTAGS}).`, blocking: true });
  if (Object.values(item.hashtags ?? {}).flat().some((t) => /golden.?visa/i.test(t))) flags.push({ code: "banned_phrase", message: "A hashtag mentions the golden visa.", blocking: true });

  // Rule 3: Dubai listing posts need the DLD permit number (on the image and in the caption).
  let permitOk: boolean | null = null;
  if (listing?.market === "dubai") {
    permitOk = !!listing.permitNumber && Object.entries(item.captions ?? {}).every(([p, t]) => partial(p) || t.includes(listing.permitNumber!));
    if (!listing.permitNumber) flags.push({ code: "permit_missing", message: `Dubai listing "${listing.title}" has no DLD advertising permit number. It can't be posted.`, blocking: true });
    else if (!permitOk) flags.push({ code: "permit_missing", message: "The DLD permit number is missing from a caption.", blocking: true });
    if (!brand.permit.confirmedByCompliance) flags.push({ code: "permit_unconfirmed", message: "Compliance hasn't confirmed the Dubai permit rules yet (Settings → Brand).", blocking: false });
  }
  if (listing && !/^approved/.test(listing.status ?? "")) flags.push({ code: "listing_not_live", message: `The listing is "${listing.status}" in rino_be, not approved.`, blocking: true });

  // Reels and videos can't be approved without the video (auto-made in Step 6, or uploaded in Create).
  if (item.format === "reel" || item.format === "video") {
    const assets = await db.select().from(schema.contentAssets).where(eq(schema.contentAssets.itemId, item.id));
    const video = assets.find((a) => a.kind === "video");
    if (!video) {
      const msg = item.onImage?.media === "auto-reel"
        ? "Needs its video: the reel is made automatically once the video tools (FFmpeg) are installed, or upload a video in Create."
        : "Needs a video: pick one from the Library in Create.";
      flags.push({ code: "needs_video", message: msg, blocking: true });
    } else {
      // Each platform's limits (length, size, shape). "no" blocks approval; "warn" is shown.
      const info = { kind: "video", mime: video.mime ?? "video/mp4", sizeBytes: video.sizeBytes ?? 0, width: video.width, height: video.height, durationSec: video.durationSec != null ? Number(video.durationSec) : null };
      for (const p of item.platforms) {
        const fit = checkMedia(info, p as Platform, item.format as Format);
        if (fit.level === "no") flags.push({ code: "video_limit", message: `${p}: ${fit.notes.join("; ")}.`, blocking: true });
        else if (fit.level === "warn") flags.push({ code: "video_fit", message: `${p}: ${fit.notes.join("; ")}.`, blocking: false });
      }
      if (item.platforms.includes("youtube") && !assets.some((a) => a.role === "cover")) flags.push({ code: "no_cover", message: "No cover frame picked: YouTube and Instagram will choose one.", blocking: false });
    }
  }

  // Non-blocking reminders.
  if (item.captions?.instagram_ar) flags.push({ code: "arabic_check", message: "Arabic caption needs a native speaker's check.", blocking: false });
  if (!brand.cta.whatsappNumber) flags.push({ code: "no_whatsapp", message: "No WhatsApp number in Settings → Brand, so there's no click-to-chat link.", blocking: false });

  return { checkedAt: new Date().toISOString(), numbersChecked, permitOk, flags };
}

export const hasBlocking = (c: ComplianceResult | null | undefined) => !c || c.flags.some((f) => f.blocking);
