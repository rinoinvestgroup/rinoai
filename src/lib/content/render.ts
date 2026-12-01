// Renders a content item's images with the built-in templates and stores them (content_assets).
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Brand } from "@/lib/brand";
import { builtin, type CreativeCopy, type CreativeRequest, type SizeName, type TemplateName } from "@/lib/creative";
import { listingFacts } from "@/lib/listings/facts";
import { putFile } from "@/lib/storage";

type Item = typeof schema.contentItems.$inferSelect;

export function creativeRequest(item: Item, listing: typeof schema.listingsCache.$inferSelect | null, brand: Brand): CreativeRequest {
  const o = item.onImage ?? {};
  const template = (o.template ?? "tip-card") as TemplateName;
  const size = (o.size ?? (item.format === "story" ? "story" : "portrait")) as SizeName;
  const facts = o.facts ?? [];
  let copy: CreativeCopy = {};
  if (template === "tip-list") copy = { headline: o.headline, subline: o.subline, points: facts, link: brand.cta.spainBusinessWebsite.replace(/^https?:\/\//, "") };
  else if (template === "tip-card") copy = { headline: o.headline, quote: facts[0], attribution: o.source };
  else if (template === "market-insight") copy = { headline: o.headline, bigNumber: o.bigNumber, takeaway: facts[0], source: o.source };
  return { template, size, lang: "en", listing: listing ? listingFacts(listing) : undefined, copy };
}

/** Renders (or re-renders) the item's images. Replaces its previous assets. */
export async function renderItem(item: Item, brand: Brand) {
  const listing = item.listingId ? (await db.query.listingsCache.findFirst({ where: eq(schema.listingsCache.id, item.listingId) })) ?? null : null;
  const slides = await builtin.render(creativeRequest(item, listing, brand), brand);
  await db.delete(schema.contentAssets).where(eq(schema.contentAssets.itemId, item.id));
  const rows = [];
  for (const [i, s] of slides.entries()) {
    const f = await putFile(`content/${item.planWeek ?? "unplanned"}/${item.trackingCode ?? item.id}-${s.role}.png`, s.png, "image/png");
    rows.push({ itemId: item.id, kind: "image", role: s.role, position: i, width: s.width, height: s.height, url: f.url, source: "template", prompt: item.onImage?.template ?? null });
  }
  if (rows.length) await db.insert(schema.contentAssets).values(rows);
  return rows.length;
}
