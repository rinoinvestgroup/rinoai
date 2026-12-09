// Fills a Canva brand template from TICK's own data (listing data, knowledge facts, Brand). Rule 2: nothing is typed or
// invented. Every field in the template must be filled by TICK; otherwise Canva would keep the template's sample
// text or stock photo, so the template is refused with the list of fields to rename.
import type { Brand } from "@/lib/brand";
import type { ListingFacts } from "./types";

/** Field names TICK understands (case, spaces, "-" and "_" ignored). Shown in Settings → Canva. */
export const CANVA_FIELDS: { names: string[]; what: string }[] = [
  { names: ["headline", "title", "heading"], what: "Listing title, or the headline you pick in Create" },
  { names: ["subline", "subtitle", "subheading"], what: "Area and market (listings) or the template's subline" },
  { names: ["price"], what: "Listing price, e.g. AED 675,000 (\"From …\" when the listing says so)" },
  { names: ["area", "location", "community"], what: "Listing area" },
  { names: ["market", "country", "city"], what: "Dubai or Spain" },
  { names: ["bedrooms", "beds", "bed"], what: "Studio / 1 bedroom / 1-2 bedrooms" },
  { names: ["size"], what: "Listing size" },
  { names: ["type", "propertytype"], what: "Listing type (apartment, villa…)" },
  { names: ["handover"], what: "Listing handover date" },
  { names: ["paymentplan"], what: "Listing payment plan" },
  { names: ["permit", "permitnumber", "permitno", "dldpermit", "dldpermitnumber", "dldpermitno"], what: "DLD permit number (required on Dubai templates)" },
  { names: ["code", "ref", "reference", "trackingcode"], what: "Tracking code, e.g. TK-2649-03" },
  { names: ["fact", "fact1", "fact2", "fact3", "fact4", "fact5", "point1", "point2", "point3", "quote", "takeaway"], what: "Facts picked from the knowledge files" },
  { names: ["bignumber", "stat", "number"], what: "Big number (copied from the fact)" },
  { names: ["source"], what: "Source of the fact" },
  { names: ["website", "link", "url"], what: "Website from Brand" },
  { names: ["cta", "calltoaction"], what: "CTA text from Brand, e.g. Message us on WhatsApp" },
  { names: ["photo", "image", "mainphoto", "hero", "photo1", "photo2", "photo3", "photo4", "photo5", "photo6", "photo7", "photo8", "photo9", "photo10", "image1", "image2", "image3", "image4", "image5"], what: "Real listing photos (image fields), in order" },
];

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

export type FillContext = {
  brand: Brand;
  listing?: ListingFacts | null;
  onImage?: { headline?: string; subline?: string; facts?: string[]; bigNumber?: string; source?: string } | null;
  trackingCode?: string | null;
};

export type FillPlan = {
  text: Record<string, string>; // field → text
  images: Record<string, string>; // field → photo URL (uploaded to Canva at render time)
  problems: string[]; // fields TICK can't fill → template refused
};

const money = (l: ListingFacts) => (l.price ? `${l.priceFrom ? "From " : ""}${l.currency ?? ""} ${l.price.toLocaleString("en-US")}`.trim() : "");
const beds = (b: string | null) => (!b ? "" : b === "0" ? "Studio" : b === "1" ? "1 bedroom" : `${b} bedrooms`);

/** Works out the value for every field in the template's dataset. */
export function planFill(dataset: Record<string, { type: string }>, ctx: FillContext): FillPlan {
  const l = ctx.listing ?? null;
  const o = ctx.onImage ?? {};
  const facts = o.facts ?? [];
  const photos = l?.photos ?? [];
  const site = l ? (l.market === "spain" ? ctx.brand.cta.spainWebsite : ctx.brand.cta.website) || ctx.brand.cta.website : ctx.brand.cta.spainBusinessWebsite;
  const textFor = (n: string): string | undefined => {
    if (["headline", "title", "heading"].includes(n)) return o.headline || l?.title.split(/\s+\|\s+/)[0];
    if (["subline", "subtitle", "subheading"].includes(n)) return o.subline || (l ? [l.area, l.market === "dubai" ? "Dubai" : "Spain"].filter(Boolean).join(", ") : undefined);
    if (n === "price") return l ? money(l) : undefined;
    if (["area", "location", "community"].includes(n)) return l?.area ?? undefined;
    if (["market", "country", "city"].includes(n)) return l ? (l.market === "dubai" ? "Dubai" : "Spain") : undefined;
    if (["bedrooms", "beds", "bed"].includes(n)) return l ? beds(l.bedrooms) : undefined;
    if (n === "size") return l ? l.sizeText ?? (l.sizeSqft ? `${l.sizeSqft.toLocaleString("en-US")} sq ft` : l.sizeSqm ? `${l.sizeSqm} m²` : "") : undefined;
    if (["type", "propertytype"].includes(n)) return l?.type ?? undefined;
    if (n === "handover") return l?.handover ?? undefined;
    if (n === "paymentplan") return l?.paymentPlan ?? undefined;
    if (n.includes("permit")) return l?.permitNumber ?? undefined;
    if (["code", "ref", "reference", "trackingcode"].includes(n)) return ctx.trackingCode ?? undefined;
    const fi = n.match(/^(?:fact|point)(\d)$/);
    if (fi) return facts[Number(fi[1]) - 1];
    if (["fact", "quote", "takeaway"].includes(n)) return facts[0];
    if (["bignumber", "stat", "number"].includes(n)) return o.bigNumber;
    if (n === "source") return o.source;
    if (["website", "link", "url"].includes(n)) return site?.replace(/^https?:\/\//, "") || undefined;
    if (["cta", "calltoaction"].includes(n)) return ctx.brand.cta.text || undefined;
    return undefined;
  };
  const imageFor = (n: string): string | undefined => {
    if (!l) return undefined; // only real listing photos go into image fields (rule 4)
    const m = n.match(/^(?:photo|image)(\d+)$/);
    if (m) return photos[Number(m[1]) - 1];
    if (["photo", "image", "mainphoto", "hero"].includes(n)) return photos[0];
    return undefined;
  };

  const plan: FillPlan = { text: {}, images: {}, problems: [] };
  for (const [field, def] of Object.entries(dataset)) {
    const n = norm(field);
    if (def.type === "text") {
      const v = textFor(n)?.trim();
      if (v) plan.text[field] = v;
      else plan.problems.push(`"${field}" (text): ${CANVA_FIELDS.some((f) => f.names.includes(n)) || /^(fact|point)\d$/.test(n) || n.includes("permit") ? "no value for this item" : "TICK doesn't know this field name"}`);
    } else if (def.type === "image") {
      const v = imageFor(n);
      if (v) plan.images[field] = v;
      else plan.problems.push(`"${field}" (image): ${l ? "no listing photo for it" : "only listing photos can fill image fields"}`);
    } else {
      plan.problems.push(`"${field}" (${def.type}): TICK doesn't fill ${def.type} fields`);
    }
  }
  // Rule 3: a Dubai listing image must show the DLD permit number.
  if (l?.market === "dubai" && !Object.keys(plan.text).some((f) => norm(f).includes("permit"))) {
    plan.problems.push("Dubai listing: the template needs a permit field (e.g. \"permit\") so the DLD permit number is on the image");
  }
  return plan;
}
