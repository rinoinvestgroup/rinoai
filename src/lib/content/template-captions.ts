// Captions without AI. Filled only from listing fields, knowledge facts already on the item, and Brand settings,
// so the compliance checker can trace every number. Used when no AI provider answers.
import type { schema } from "@/db";
import type { Brand } from "@/lib/brand";
import type { Draft } from "./write";

type Item = typeof schema.contentItems.$inferSelect;
type Listing = typeof schema.listingsCache.$inferSelect;

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const money = (l: Listing) => (l.price ? `${(l.raw as { priceStarting?: boolean } | null)?.priceStarting ? "From " : ""}${l.currency ?? ""} ${Number(l.price).toLocaleString("en-US")}`.trim() : "");

/** "Marina Vista | Emaar Beachfront" → "Marina Vista" (same rule as the image headline). */
const shortTitle = (t: string) => t.split(/\s+\|\s+/)[0].trim();

function listingLines(l: Listing) {
  // As written by rino_be: "0" = studio, "2" / "1-2" = bedrooms, anything else (e.g. "3+maid") as is.
  const b = l.bedrooms?.trim() ?? "";
  const beds = !b ? "" : b === "0" ? "Studio" : /^\d+(\s*-\s*\d+)?$/.test(b) ? `${b} bedroom${b === "1" ? "" : "s"}` : b;
  const size = l.sizeSqm ? `${Number(l.sizeSqm).toLocaleString("en-US")} m²` : l.sizeSqft ? `${Number(l.sizeSqft).toLocaleString("en-US")} sq ft` : "";
  return [
    [l.type ? cap(l.type) : "", beds].filter(Boolean).join(" · "),
    size ? `Size: ${size}` : "",
    money(l) ? `Price: ${money(l)}` : "",
    l.handover ? `Handover: ${l.handover}` : "",
    l.paymentPlan ? `Payment plan: ${l.paymentPlan}` : "",
  ].filter(Boolean);
}

const marketTags = (item: Item, l: Listing | null) => {
  const kind = item.onImage?.kind;
  const area = l?.area ? [l.area.replace(/[^A-Za-z0-9]/g, "")] : [];
  if (l?.market === "dubai") return [...area, "Dubai", "DubaiRealEstate", "DubaiProperty"];
  if (l?.market === "spain") return [...area, "Spain", "SpainProperty", "RealEstateSpain"];
  if (kind === "spain-business") return ["SpainBusiness", "CompanyFormation", "Spain", "Entrepreneurs"];
  return ["RinoInvest"];
};

export function templateCaptions(item: Item, brand: Brand, listing: Listing | null): Draft {
  const o = item.onImage ?? {};
  const cta = `${brand.cta.text || "Message us on WhatsApp"}.`.replace(/\.\.$/, ".");
  let headline: string;
  let lines: string[];
  let shortLine: string;

  if (listing) {
    const t = shortTitle(listing.title);
    const where = listing.area && !t.toLowerCase().includes(listing.area.toLowerCase()) && !/\bin\b/i.test(t) ? ` in ${listing.area}` : "";
    headline = `${t}${where}`;
    lines = listingLines(listing).map((x) => `• ${x}`);
    shortLine = [headline, money(listing)].filter(Boolean).join(" · ");
  } else {
    headline = o.headline ?? item.brief ?? "RINO Invest Group";
    const facts = o.facts ?? [];
    lines = facts.length > 1 ? facts.map((f) => `• ${f}`) : facts; // bullets, not "1." (list numbers would look like untraced facts)
    if (o.bigNumber && !facts.some((f) => f.includes(o.bigNumber!))) lines.unshift(o.bigNumber);
    shortLine = facts[0] ? `${headline}: ${facts[0]}` : headline;
  }

  const body = [headline, lines.join("\n"), cta].filter(Boolean).join("\n\n");
  const isStory = item.format === "story";
  return {
    instagram: isStory ? [headline, cta].join("\n\n") : body,
    facebook: body,
    linkedin: [headline, lines.join("\n"), listing ? "Contact our team for details." : "Talk to our team to find out more."].filter(Boolean).join("\n\n"),
    tiktok: [shortLine, cta].join(" "),
    youtube_title: headline.slice(0, 90),
    youtube_description: body,
    instagram_ar: "", // Arabic needs AI and a native check; templates don't translate
    hashtags: marketTags(item, listing),
    youtube_tags: marketTags(item, listing),
    cta,
    hook: headline,
  };
}
