// Auto-made reels (9:16, 15–30 s): real listing photos, or Spain Business / insight / company text slides.
// Each segment = a background (photo, or navy) + a transparent text overlay; ffmpeg.ts animates and joins them.
// Same fact rules as the images: listing text comes only from listing fields, tip text only from content/knowledge,
// Dubai frames always show the DLD permit, and Arabic appears only from source text (title_ar) when Brand allows it.
import type { ReactElement } from "react";
import { ImageResponse } from "next/og";
import sharp from "sharp";
import type { Brand } from "@/lib/brand";
import { satoriFonts } from "./fonts";
import { C, T, Logo, Chip, CtaPill, PermitCard, listingFacts, priceText } from "./kit";
import { Root, Shade, listingHeadline, needsPermit, ctaText, marketLabel } from "./templates";
import { preparePhotos } from "./photos";
import { CreativeBlocked, type ListingFacts } from "./types";

export const REEL = { width: 1080, height: 1920, minSec: 15, maxSec: 30, fade: 0.5 } as const;
const W = REEL.width, H = REEL.height;
// Instagram/TikTok/YouTube draw their buttons over the bottom ~25% and the right edge: keep text out of there.
const PAD = 72, SAFE_RIGHT = 150, SAFE_TOP = 250, SAFE_BOTTOM = 1450;

export type ReelText = {
  kind: string; // spain-business | insight | company | greeting
  headline: string;
  subline?: string;
  points: string[]; // knowledge facts, as written
  bigNumber?: string; // insight: copied from points[0]
  source?: string;
};
export type ReelInput =
  | { type: "listing"; listing: ListingFacts; arabic: boolean }
  | { type: "text"; text: ReelText };

export type ReelPart = { role: string; bg: Buffer; overlay: Buffer | null; seconds: number; still: boolean };

async function png(el: ReactElement) {
  const res = new ImageResponse(el, { width: W, height: H, fonts: await satoriFonts() });
  return Buffer.from(await res.arrayBuffer());
}
const Layer = ({ children }: { children: ReactElement | (ReactElement | null)[] }) => (
  <div style={{ display: "flex", position: "relative", width: W, height: H }}>{children}</div>
);
const Bottom = ({ children, top = 980 }: { children: (ReactElement | null)[]; top?: number }) => (
  // Text block grows up from the safe line, so long text never reaches the app buttons.
  <div style={{ position: "absolute", left: PAD, bottom: H - SAFE_BOTTOM, width: W - PAD - SAFE_RIGHT, minHeight: 0, maxHeight: SAFE_BOTTOM - top, display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 22 }}>{children}</div>
);
// Dark gradient behind the text so it reads on any photo.
const Scrim = () => <Shade w={W} h={H} css="linear-gradient(180deg, rgba(11,29,58,0.55) 0%, rgba(11,29,58,0) 18%, rgba(11,29,58,0) 40%, rgba(11,29,58,0.82) 62%, rgba(11,29,58,0.9) 80%, rgba(11,29,58,0.55) 100%)" />;

async function topBar(brand: Brand, l?: ListingFacts) {
  const permit = l && needsPermit(l, brand) ? <PermitCard l={l} brand={brand} scale={0.62} /> : null;
  return (
    <div style={{ position: "absolute", top: SAFE_TOP - 120, left: PAD, width: W - PAD * 2, display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
      {await Logo({ width: 230 })}{permit ?? <div style={{ display: "flex" }} />}
    </div>
  );
}

async function navyBg() {
  return png(
    <Root w={W} h={H} bg={C.navy}>
      <Shade w={W} h={H} css="radial-gradient(900px 900px at 85% 12%, rgba(201,168,76,0.22) 0%, rgba(11,29,58,0) 70%)" />
      <Shade w={W} h={H} css="radial-gradient(800px 800px at 10% 95%, rgba(201,168,76,0.12) 0%, rgba(11,29,58,0) 70%)" />
    </Root>,
  );
}

async function photoBg(dataUri: string) {
  const buf = Buffer.from(dataUri.split(",")[1], "base64");
  return sharp(buf).resize(W, H, { fit: "cover", position: "attention" }).jpeg({ quality: 88 }).toBuffer();
}

/** Closing card: logo, call to action, web address, and (Dubai) the permit with its QR. Shown without motion. */
async function endCard(brand: Brand, opts: { link?: string; listing?: ListingFacts }) {
  const l = opts.listing;
  const link = (opts.link ?? "").replace(/^https?:\/\//, "").replace(/\/$/, "");
  return png(
    <Root w={W} h={H} bg={C.navy}>
      <Shade w={W} h={H} css="radial-gradient(800px 700px at 50% 42%, rgba(201,168,76,0.24) 0%, rgba(11,29,58,0) 70%)" />
      <div style={{ position: "absolute", left: PAD, top: SAFE_TOP, width: W - PAD * 2, height: SAFE_BOTTOM - SAFE_TOP, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 46 }}>
        {await Logo({ width: 560 })}
        <div style={{ display: "flex", width: 140, height: 4, background: C.gold }} />
        {await CtaPill({ text: ctaText(brand, "en"), lang: "en", scale: 1.25 })}
        {brand.cta.whatsappNumber ? await T(brand.cta.whatsappNumber, "en", { size: 40, weight: 700, color: C.white, maxWidth: 800, align: "center" }) : null}
        {link ? await T(link, "en", { size: 38, weight: 700, color: C.gold, maxWidth: 860, align: "center" }) : null}
        {l && needsPermit(l, brand) ? <PermitCard l={l} brand={brand} scale={1} /> : null}
      </div>
    </Root>,
  );
}

/** Seconds per segment so the whole reel lands in 15–30 s (cross-fades overlap by REEL.fade). */
function fit(parts: { want: number }[], end: number) {
  const fade = REEL.fade * parts.length; // n segments + end card = n fades
  let total = parts.reduce((a, p) => a + p.want, 0) + end - fade;
  const k = total < REEL.minSec ? (REEL.minSec + 0.5 - end + fade) / (total - end + fade) : total > REEL.maxSec ? (REEL.maxSec - 0.5 - end + fade) / (total - end + fade) : 1;
  const out = parts.map((p) => Math.round(p.want * k * 10) / 10);
  total = out.reduce((a, b) => a + b, 0) + end - fade;
  return { seconds: out, total };
}

const readSec = (s: string, min = 3.2, max = 6.5) => Math.min(max, Math.max(min, 1.6 + s.split(/\s+/).length / 3)); // ~3 words a second

async function listingParts(brand: Brand, l: ListingFacts, arabic: boolean): Promise<{ parts: Omit<ReelPart, "seconds">[]; want: number[]; link: string }> {
  if (needsPermit(l, brand) && !l.permitNumber?.trim()) throw new CreativeBlocked("permit_missing", `Dubai listing "${l.title}" has no DLD advertising permit number.`);
  const photos = l.sample ? l.photos : await preparePhotos(l.photos, 6);
  if (!photos.length) throw new CreativeBlocked("no_photos", `Listing "${l.title}" has no photos. Reels use real listing photos only.`);
  const top = await topBar(brand, l);
  const head = listingHeadline(l, { template: "story-frame", size: "story", lang: "en" });
  const arTitle = arabic && l.titleAr ? l.titleAr.split(/\s+\|\s+/)[0].trim() : null; // source text only, never translated
  const price = priceText(l, "en");
  const facts = listingFacts(l, "en");
  const sizeBeds = facts.filter((f) => f.key === "bedrooms" || f.key === "size");
  const terms = facts.filter((f) => f.key === "handover" || f.key === "paymentPlan");
  const tw = W - PAD - SAFE_RIGHT;

  const slides: { el: ReactElement; want: number }[] = [];
  slides.push({ want: 4.5, el: (
    <Layer>
      <Scrim />{top}
      <Bottom>{[
        await Chip({ text: marketLabel(l, "en"), lang: "en", scale: 1 }),
        l.area ? await T(l.area, "en", { size: 34, weight: 700, color: C.gold, maxWidth: tw, upper: true, letterSpacing: 5 }) : null,
        await T(head, "en", { size: 76, weight: 700, font: "display", color: C.white, maxWidth: tw, lineHeight: 1.1 }),
        arTitle ? await T(arTitle, "ar", { size: 52, weight: 700, color: C.goldSoft, maxWidth: tw, align: "left" }) : null,
      ]}</Bottom>
    </Layer>
  ) });
  if (price) slides.push({ want: 4, el: (
    <Layer>
      <Scrim />{top}
      <Bottom>{[
        price.label ? await T(price.label, "en", { size: 40, color: C.goldSoft, maxWidth: tw }) : null,
        await T(price.value, "en", { size: 110, weight: 700, font: "display", color: C.gold, maxWidth: tw }),
        l.type ? await T(l.type.replace(/[-/]/g, " "), "en", { size: 38, weight: 600, color: C.white, maxWidth: tw, upper: true, letterSpacing: 4 }) : null,
      ]}</Bottom>
    </Layer>
  ) });
  for (const group of [sizeBeds, terms]) {
    if (!group.length) continue;
    const rows = await Promise.all(group.map((f) => T(f.text, "en", { size: 58, weight: 700, color: C.white, maxWidth: tw - 50 })));
    slides.push({ want: 4, el: (
      <Layer>
        <Scrim />{top}
        <Bottom>{rows.map((r, i) => (
          <div key={i} style={{ display: "flex", alignItems: "center", gap: 26 }}>
            <div style={{ display: "flex", width: 16, height: 16, borderRadius: 99, background: C.gold }} />{r}
          </div>
        ))}</Bottom>
      </Layer>
    ) });
  }
  // At least 3 photo segments (more photos make a better reel); extra ones carry just the area name.
  while (slides.length < Math.min(5, Math.max(3, photos.length))) {
    slides.push({ want: 3.5, el: (
      <Layer>
        <Scrim />{top}
        <Bottom>{[await T(l.area ?? head, "en", { size: 44, weight: 700, color: C.white, maxWidth: tw, upper: true, letterSpacing: 4 })]}</Bottom>
      </Layer>
    ) });
  }
  const parts: Omit<ReelPart, "seconds">[] = [];
  for (const [i, s] of slides.entries()) {
    parts.push({ role: `seg-${i + 1}`, bg: await photoBg(photos[i % photos.length]), overlay: await png(s.el), still: false });
  }
  const link = l.market === "dubai" ? brand.cta.website : brand.cta.spainWebsite || brand.cta.website;
  return { parts, want: slides.map((s) => s.want), link };
}

async function textParts(brand: Brand, t: ReelText): Promise<{ parts: Omit<ReelPart, "seconds">[]; want: number[]; link: string }> {
  const points = t.points.flatMap((p) => p.split(/(?<=[.!?])\s+(?=[A-Z0-9€])/)).map((p) => p.trim()).filter(Boolean).slice(0, 5);
  if (!t.headline || (!points.length && t.kind !== "greeting")) throw new CreativeBlocked("no_points", "A text reel needs a title and at least one fact from the knowledge files.");
  const bg = await navyBg();
  const tw = W - PAD - SAFE_RIGHT;
  const chipText = t.subline ?? (t.kind === "spain-business" ? "Spain Business Formation" : t.kind === "insight" ? "Why Spain" : "RINO Invest Group");
  const logoTop = <div style={{ position: "absolute", top: SAFE_TOP - 120, left: PAD, display: "flex" }}>{await Logo({ width: 230 })}</div>;
  const src = t.source ? await T(`Source: ${t.source.replace(/^https?:\/\//, "")}`, "en", { size: 28, color: C.goldSoft, maxWidth: tw }) : null;

  const slides: { el: ReactElement; want: number }[] = [];
  slides.push({ want: readSec(t.headline, 3.5, 5), el: (
    <Layer>
      {logoTop}
      <div style={{ position: "absolute", left: PAD, top: SAFE_TOP + 40, height: SAFE_BOTTOM - SAFE_TOP - 140, width: tw, display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "flex-start", gap: 34 }}>
        {await Chip({ text: chipText, lang: "en", scale: 1.1 })}
        {await T(t.headline, "en", { size: 92, weight: 700, font: "display", color: C.white, maxWidth: tw, lineHeight: 1.1 })}
        <div style={{ display: "flex", width: 150, height: 5, background: C.gold }} />
      </div>
    </Layer>
  ) });
  if (t.bigNumber && points[0]?.includes(t.bigNumber)) {
    slides.push({ want: readSec(points[0], 4.5), el: (
      <Layer>
        {logoTop}
        <div style={{ position: "absolute", left: PAD, top: SAFE_TOP + 40, height: SAFE_BOTTOM - SAFE_TOP - 140, width: tw, display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "flex-start", gap: 30 }}>
          {await T(t.bigNumber, "en", { size: 190, weight: 700, font: "display", color: C.gold, maxWidth: tw, lineHeight: 1 })}
          {await T(points[0], "en", { size: 50, weight: 600, color: C.white, maxWidth: tw, lineHeight: 1.3 })}
          {src}
        </div>
      </Layer>
    ) });
    points.shift();
  }
  for (const [i, p] of points.entries()) {
    slides.push({ want: readSec(p), el: (
      <Layer>
        {logoTop}
        <div style={{ position: "absolute", left: PAD, top: SAFE_TOP + 40, height: SAFE_BOTTOM - SAFE_TOP - 140, width: tw, display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "flex-start", gap: 36 }}>
          {points.length > 1 ? <div style={{ display: "flex", width: 110, height: 110, borderRadius: 999, border: `4px solid ${C.gold}`, alignItems: "center", justifyContent: "center", fontFamily: "Inter", fontWeight: 700, fontSize: 50, color: C.gold }}>{String(i + 1)}</div> : null}
          {await T(p, "en", { size: p.length > 140 ? 54 : 66, weight: 600, color: C.white, maxWidth: tw, lineHeight: 1.28 })}
          {src}
        </div>
      </Layer>
    ) });
  }
  const parts: Omit<ReelPart, "seconds">[] = [];
  for (const [i, s] of slides.entries()) parts.push({ role: `seg-${i + 1}`, bg, overlay: await png(s.el), still: false });
  const link = t.kind === "spain-business" || t.kind === "insight" ? brand.cta.spainBusinessWebsite : brand.cta.website;
  return { parts, want: slides.map((s) => s.want), link };
}

/** All segments with their timing, plus the cover image (first segment, as a JPEG). */
export async function reelParts(brand: Brand, input: ReelInput) {
  const built = input.type === "listing" ? await listingParts(brand, input.listing, input.arabic) : await textParts(brand, input.text);
  const END = 3.5;
  const { seconds, total } = fit(built.want.map((want) => ({ want })), END);
  const parts: ReelPart[] = built.parts.map((p, i) => ({ ...p, seconds: seconds[i] }));
  parts.push({ role: "end", bg: await endCard(brand, { link: built.link, listing: input.type === "listing" ? input.listing : undefined }), overlay: null, seconds: END, still: true });
  const first = parts[0];
  const cover = await sharp(first.bg).composite(first.overlay ? [{ input: first.overlay }] : []).jpeg({ quality: 86 }).toBuffer();
  return { parts, cover, totalSec: Math.round(total * 10) / 10 };
}
