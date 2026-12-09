// Renders a content item's images with the built-in templates and stores them (content_assets).
import { eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Brand } from "@/lib/brand";
import { builtin, type CreativeCopy, type CreativeRequest, type SizeName, type TemplateName } from "@/lib/creative";
import { listingFacts } from "@/lib/listings/facts";
import { putFile } from "@/lib/storage";
import { fillAndExport } from "@/lib/creative/canva-render";
import sharp from "sharp";

type Item = typeof schema.contentItems.$inferSelect;

export function creativeRequest(item: Item, listing: typeof schema.listingsCache.$inferSelect | null, brand: Brand): CreativeRequest {
  const o = item.onImage ?? {};
  const template = (o.template ?? "tip-card") as TemplateName;
  const size = (o.size ?? (item.format === "story" ? "story" : "portrait")) as SizeName;
  const facts = o.facts ?? [];
  let copy: CreativeCopy = {};
  if (template === "tip-list") copy = { headline: o.headline, subline: o.subline, points: facts, link: brand.cta.spainBusinessWebsite.replace(/^https?:\/\//, "") };
  else if (template === "tip-card") copy = { headline: o.headline, quote: facts[0], attribution: o.source };
  else if (template === "greeting") copy = { headline: o.headline, subline: "RINO Invest Group", takeaway: facts[0] };
  else if (template === "market-insight") copy = { headline: o.headline, bigNumber: o.bigNumber, takeaway: facts[0], source: o.source };
  return { template, size, lang: "en", listing: listing ? listingFacts(listing) : undefined, copy };
}

/** Renders (or re-renders) the item's images. Replaces its previous assets. */
export async function renderItem(item: Item, brand: Brand) {
  const listing = item.listingId ? (await db.query.listingsCache.findFirst({ where: eq(schema.listingsCache.id, item.listingId) })) ?? null : null;
  const o = item.onImage ?? {};
  const one = item.format === "post" || item.format === "story" || item.format === "reel" || item.format === "video";

  // The team's own files from the Library: used as they are, in the order picked.
  if (o.media === "library") {
    const ids = o.mediaIds ?? [];
    const files = ids.length ? await db.select().from(schema.media).where(inArray(schema.media.id, ids)) : [];
    const ordered = ids.map((id) => files.find((f) => f.id === id)).filter((f): f is NonNullable<typeof f> => !!f).slice(0, one ? 1 : 10);
    if (!ordered.length) throw new Error("Pick at least one file from the Library.");
    if ((item.format === "reel" || item.format === "video") && ordered[0].kind !== "video") throw new Error("Reels and videos need a video file.");
    await db.delete(schema.contentAssets).where(eq(schema.contentAssets.itemId, item.id));
    await db.insert(schema.contentAssets).values(ordered.map((f, i) => ({
      itemId: item.id, kind: f.kind === "video" ? "video" : "image", role: one ? "main" : `slide-${i + 1}`, position: i,
      width: f.width, height: f.height, url: f.url, source: "upload", prompt: f.filename,
    })));
    return ordered.length;
  }

  // Real listing photos without branding (rule 4). Not for Dubai: the permit must be printed on the image (rule 3).
  if (o.media === "listing-photos") {
    if (!listing) throw new Error("Pick a listing.");
    if (listing.market === "dubai") throw new Error("Dubai listings use a branded template, so the DLD permit number is on the image.");
    const photos = listing.photos.slice(0, one ? 1 : 10);
    if (!photos.length) throw new Error("This listing has no photos.");
    await db.delete(schema.contentAssets).where(eq(schema.contentAssets.itemId, item.id));
    await db.insert(schema.contentAssets).values(photos.map((url, i) => ({
      itemId: item.id, kind: "image", role: one ? "main" : `slide-${i + 1}`, position: i, url, source: "listing_photo", prompt: listing.id,
    })));
    return photos.length;
  }

  // A Canva brand template (Settings → Canva). Same rules: real listing data and photos only, permit on Dubai images.
  if (o.canvaTemplateId) {
    if (listing?.market === "dubai" && !listing.permitNumber) throw new Error("Dubai listing without a DLD permit number can't be posted.");
    const r = await fillAndExport(o.canvaTemplateId, { brand, listing: listing ? listingFacts(listing) : null, onImage: o, trackingCode: item.trackingCode },
      `${item.trackingCode ?? item.id} ${item.brief ?? ""}`.trim(), item.id);
    const pngs = one ? r.pngs.slice(0, 1) : r.pngs.slice(0, 10);
    await db.delete(schema.contentAssets).where(eq(schema.contentAssets.itemId, item.id));
    const rows = [];
    for (const [i, png] of pngs.entries()) {
      const meta = await sharp(png).metadata();
      const role = one ? (item.format === "story" ? "story" : "main") : `slide-${i + 1}`;
      const f = await putFile(`content/${item.planWeek ?? "unplanned"}/${item.trackingCode ?? item.id}-canva-${role}.png`, png, "image/png");
      rows.push({ itemId: item.id, kind: "image", role, position: i, width: meta.width ?? null, height: meta.height ?? null, url: f.url, source: "canva", prompt: `canva:${o.canvaTemplateId}${r.editUrl ? ` ${r.editUrl}` : ""}` });
    }
    if (rows.length) await db.insert(schema.contentAssets).values(rows);
    return rows.length;
  }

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
