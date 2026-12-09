// Renders a content item's images with the built-in templates and stores them (content_assets).
import { eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Brand } from "@/lib/brand";
import { builtin, type CreativeCopy, type CreativeRequest, type SizeName, type TemplateName } from "@/lib/creative";
import { listingFacts } from "@/lib/listings/facts";
import { putFile } from "@/lib/storage";
import { fillAndExport } from "@/lib/creative/canva-render";
import sharp from "sharp";
import { reelParts, type ReelInput } from "@/lib/creative/reel";
import { FfmpegMissing, ffmpegAvailable, frameAt, probe, slideshow, trim, withTemp } from "@/lib/creative/ffmpeg";
import { writeFile, readFile, stat } from "node:fs/promises";
import { join } from "node:path";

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

  // Auto-made reel: listing photos, or knowledge slides (Step 6).
  if (o.media === "auto-reel") return renderReel(item, listing, brand);

  // An uploaded video for a reel/video, with trim and cover frame (needs the video tools).
  if (o.media === "library" && (item.format === "reel" || item.format === "video")) return attachVideo(item);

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

/** Downloads a stored file (Blob or local /creatives URL) into the temp folder. */
async function download(url: string, file: string) {
  const res = await fetch(url, { signal: AbortSignal.timeout(120_000) });
  if (!res.ok) throw new Error(`Couldn't read ${url.split("/").pop()} (${res.status}).`);
  await writeFile(file, Buffer.from(await res.arrayBuffer()));
}

/** Music picked for the item (a Library audio file), downloaded; null when none. */
async function musicFile(item: Item, dir: string) {
  const id = item.onImage?.musicId;
  if (!id) return null;
  const m = await db.query.media.findFirst({ where: eq(schema.media.id, id) });
  if (!m || m.kind !== "audio") throw new Error("The music track was removed from the Library. Pick another or none.");
  const f = join(dir, `music${m.filename.replace(/^.*(\.[a-z0-9]{2,4})$/i, "$1")}`);
  await download(m.url, f);
  return f;
}

async function saveVideo(item: Item, mp4: Buffer, cover: Buffer | null, meta: { width: number | null; height: number | null; durationSec: number | null; source: string; prompt: string | null }) {
  const base = `content/${item.planWeek ?? "unplanned"}/${item.trackingCode ?? item.id}`;
  const v = await putFile(`${base}-reel.mp4`, mp4, "video/mp4");
  const rows: (typeof schema.contentAssets.$inferInsert)[] = [{
    itemId: item.id, kind: "video", role: "main", position: 0, width: meta.width, height: meta.height, url: v.url, source: meta.source, prompt: meta.prompt,
    mime: "video/mp4", sizeBytes: mp4.length, durationSec: meta.durationSec != null ? String(Math.round(meta.durationSec * 10) / 10) : null,
  }];
  if (cover) {
    const c = await putFile(`${base}-cover.jpg`, cover, "image/jpeg");
    const cm = await sharp(cover).metadata();
    rows.push({ itemId: item.id, kind: "thumbnail", role: "cover", position: 1, width: cm.width ?? null, height: cm.height ?? null, url: c.url, source: meta.source, prompt: "cover" });
  }
  await db.delete(schema.contentAssets).where(eq(schema.contentAssets.itemId, item.id));
  await db.insert(schema.contentAssets).values(rows);
  return rows.length;
}

/** Makes the reel MP4 + cover for an auto-reel item. */
export async function renderReel(item: Item, listing: typeof schema.listingsCache.$inferSelect | null, brand: Brand) {
  if (!ffmpegAvailable()) throw new FfmpegMissing();
  const o = item.onImage ?? {};
  let input: ReelInput;
  if (listing) {
    if (listing.market === "dubai" && !listing.permitNumber) throw new Error("Dubai listing without a DLD permit number can't be posted.");
    // One video goes to every platform of the item, so Arabic only when Brand allows Arabic on all of them.
    const arabic = item.platforms.every((p) => ((brand.languages as Record<string, string[]>)[p] ?? []).includes("ar"));
    input = { type: "listing", listing: listingFacts(listing), arabic };
  } else {
    input = { type: "text", text: { kind: o.kind ?? "company", headline: o.headline ?? "", subline: o.subline, points: o.facts ?? [], bigNumber: o.bigNumber, source: o.source } };
  }
  const { parts, cover, totalSec } = await reelParts(brand, input);
  return withTemp(async (dir) => {
    const segs = [];
    for (const [i, p] of parts.entries()) {
      const bg = join(dir, `bg${i}.${p.still ? "png" : "jpg"}`);
      await writeFile(bg, p.bg);
      let overlay: string | undefined;
      if (p.overlay) { overlay = join(dir, `ov${i}.png`); await writeFile(overlay, p.overlay); }
      segs.push({ bg, overlay, seconds: p.seconds, still: p.still });
    }
    const out = join(dir, "reel.mp4");
    const music = await musicFile(item, dir);
    await slideshow(dir, segs, { out, music: music ?? undefined });
    const info = await probe(out);
    return saveVideo(item, await readFile(out), cover, {
      width: info.width ?? 1080, height: info.height ?? 1920, durationSec: info.durationSec ?? totalSec, source: "reel",
      prompt: `auto-reel:${listing ? "listing" : o.kind ?? "text"}${music ? " +music" : ""}`,
    });
  });
}

/** Uploaded video for a reel/video: trimmed and given a cover frame when asked (needs the video tools). */
async function attachVideo(item: Item) {
  const o = item.onImage ?? {};
  const id = o.mediaIds?.[0];
  const m = id ? await db.query.media.findFirst({ where: eq(schema.media.id, id) }) : null;
  if (!m) throw new Error("Pick a video from the Library.");
  if (m.kind !== "video") throw new Error("Reels and videos need a video file.");
  const wantsEdit = o.trimStart != null || o.trimEnd != null || o.coverAt != null;
  const dur = m.durationSec != null ? Number(m.durationSec) : null;
  if (!ffmpegAvailable()) {
    if (wantsEdit) throw new FfmpegMissing();
    await db.delete(schema.contentAssets).where(eq(schema.contentAssets.itemId, item.id));
    await db.insert(schema.contentAssets).values({
      itemId: item.id, kind: "video", role: "main", position: 0, width: m.width, height: m.height, url: m.url, source: "upload", prompt: m.filename,
      mime: m.mime, sizeBytes: m.sizeBytes, durationSec: m.durationSec,
    });
    return 1;
  }
  return withTemp(async (dir) => {
    const src = join(dir, `in${m.filename.replace(/^.*(\.[a-z0-9]{2,4})$/i, "$1") || ".mp4"}`);
    await download(m.url, src);
    const start = Math.max(0, o.trimStart ?? 0);
    const end = o.trimEnd != null && o.trimEnd > start ? o.trimEnd : null;
    let file = src;
    if (start > 0 || (end != null && (dur == null || end < dur - 0.05))) {
      file = join(dir, "trimmed.mp4");
      await trim(src, file, start, end);
    }
    const info = await probe(file);
    // Cover time is on the original video's timeline; shift it into the trimmed clip.
    const coverAt = Math.min(Math.max(0, (o.coverAt ?? start) - (file === src ? 0 : start)), Math.max(0, (info.durationSec ?? 1) - 0.1));
    const cover = await frameAt(file, coverAt, join(dir, "cover.jpg"));
    if (file === src) {
      // Not cut: keep the original file, add the cover.
      const c = await putFile(`content/${item.planWeek ?? "unplanned"}/${item.trackingCode ?? item.id}-cover.jpg`, cover, "image/jpeg");
      const cm = await sharp(cover).metadata();
      await db.delete(schema.contentAssets).where(eq(schema.contentAssets.itemId, item.id));
      await db.insert(schema.contentAssets).values([
        { itemId: item.id, kind: "video", role: "main", position: 0, width: info.width ?? m.width, height: info.height ?? m.height, url: m.url, source: "upload", prompt: m.filename, mime: m.mime, sizeBytes: m.sizeBytes, durationSec: info.durationSec != null ? String(info.durationSec) : m.durationSec },
        { itemId: item.id, kind: "thumbnail", role: "cover", position: 1, width: cm.width ?? null, height: cm.height ?? null, url: c.url, source: "upload", prompt: "cover" },
      ]);
      return 2;
    }
    const size = (await stat(file)).size;
    if (size > 300 * 1024 * 1024) throw new Error("The trimmed video is over 300 MB. Trim it shorter.");
    return saveVideo(item, await readFile(file), cover, { width: info.width, height: info.height, durationSec: info.durationSec, source: "upload", prompt: `${m.filename} · trimmed ${start.toFixed(1)}–${(end ?? info.durationSec ?? 0).toFixed(1)} s` });
  });
}
