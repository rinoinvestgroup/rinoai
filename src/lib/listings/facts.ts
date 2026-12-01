import type { schema } from "@/db";
import type { ListingFacts } from "@/lib/creative/types";

type Row = typeof schema.listingsCache.$inferSelect;
const num = (v: string | null) => (v == null ? null : Number(v));

/** listings_cache row → the facts a creative may print. */
export function listingFacts(r: Row): ListingFacts {
  const raw = (r.raw ?? {}) as { priceStarting?: boolean };
  return {
    id: r.id, market: r.market as "dubai" | "spain", title: r.title, titleAr: r.titleAr, area: r.area, type: r.type,
    bedrooms: r.bedrooms, sizeText: r.sizeText, sizeSqft: num(r.sizeSqft), sizeSqm: num(r.sizeSqm),
    price: num(r.price), priceFrom: !!raw.priceStarting, currency: r.currency, handover: r.handover, paymentPlan: r.paymentPlan,
    photos: r.photos, permitNumber: r.permitNumber, permitQrUrl: r.permitQrUrl,
  };
}
