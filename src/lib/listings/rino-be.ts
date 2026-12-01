// rino_be listings API (the API behind rinoproperties.com). Read-only: TICK only ever GETs from it.
// Found 2026-12-01 in rinoinvestgroup/rino_frontend (src/services/httpServices.ts): GET {base}/items?page=&limit=
// Public, no auth for reads. Response: { success, page, limit, total, count, data: Item[] }.
import type { schema } from "@/db";

type Insert = typeof schema.listingsCache.$inferInsert;

/** The rino_be fields TICK uses (the API returns more; the full item is kept in `raw`). */
export type RinoItem = {
  _id: string; title: string; title_ar?: string; slug?: string; type?: string; listing_type?: string | null;
  category?: string; property_type?: string; status?: string; city?: string; state?: string; country?: string;
  address_name?: string; price?: number | null; priceStarting?: boolean; bedrooms?: string | number | null;
  area_size?: string | number | null; dld_permit_number?: string | null; image?: string[]; gallery?: string[];
  deletedAt?: string | null; updatedAt?: string;
};

export function rinoBeBase() {
  return (process.env.RINO_BE_API_URL ?? "").replace(/\/+$/, "");
}

export async function fetchRinoItems(base = rinoBeBase()): Promise<RinoItem[]> {
  if (!base) throw new Error("RINO_BE_API_URL is not set");
  const all: RinoItem[] = [];
  for (let page = 1; page <= 40; page++) {
    const res = await fetch(`${base}/items?page=${page}&limit=50`, { cache: "no-store", signal: AbortSignal.timeout(30000) });
    if (!res.ok) throw new Error(`rino_be /items page ${page}: HTTP ${res.status}`);
    const j = (await res.json()) as { total?: number; data?: RinoItem[] };
    const rows = j.data ?? [];
    all.push(...rows);
    if (!rows.length || (j.total != null && all.length >= j.total)) break;
  }
  return all;
}

const clean = (v: unknown) => (v == null ? "" : String(v).trim());

/** Size: kept as written. A number is stored in sqm/sqft ONLY when the text states the unit. */
function parseSize(text: string) {
  const num = Number(text.replace(/[^\d.]/g, ""));
  if (!text || !Number.isFinite(num) || num <= 0) return { sqm: null, sqft: null };
  if (/m²|m2|sqm|sq\.?\s?m\b/i.test(text)) return { sqm: String(num), sqft: null };
  if (/sq\.?\s?ft|sqft|ft²/i.test(text)) return { sqm: null, sqft: String(num) };
  return { sqm: null, sqft: null }; // unit unknown: never guessed
}

export function mapRinoItem(x: RinoItem): Insert | null {
  const country = clean(x.country).toLowerCase();
  const market = country === "spain" || x.category === "spain" ? "spain" : country === "united arab emirates" || x.category === "uae" ? "dubai" : null;
  if (!market) return null; // e.g. Argentina: not a TICK market
  const sizeText = clean(x.area_size);
  const size = parseSize(sizeText);
  const photos = [...(x.image ?? []), ...(x.gallery ?? [])].filter((u) => /^https?:\/\//.test(u));
  const price = typeof x.price === "number" && x.price > 0 ? String(x.price) : null;
  return {
    id: `rino_be:${x._id}`,
    source: "rino_be",
    market,
    title: clean(x.title),
    titleAr: clean(x.title_ar) || null,
    area: clean(x.city) || clean(x.state) || null,
    type: clean(x.property_type) || null,
    bedrooms: clean(x.bedrooms) || null,
    sizeText: sizeText || null,
    sizeSqm: size.sqm,
    sizeSqft: size.sqft,
    price,
    currency: price ? (market === "spain" ? "EUR" : "AED") : null, // same rule as rinoproperties.com (EnhancedSEO.tsx)
    status: [clean(x.status), clean(x.type), clean(x.listing_type)].filter(Boolean).join(" · ") || null, // e.g. "approved · buy · off-plan"
    handover: null, // rino_be has no handover field
    paymentPlan: null, // rino_be has no payment plan field
    photos: [...new Set(photos)],
    permitNumber: clean(x.dld_permit_number) || null,
    permitQrUrl: null, // rino_be has no permit QR field
    listingUrl: x.slug ? `https://rinoproperties.com/properties/${x.slug}` : null,
    raw: { ...x, priceStarting: x.priceStarting ?? false },
    updatedAt: new Date(),
  };
}
