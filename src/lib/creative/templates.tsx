// The built-in Rino templates. Each returns one slide (or several for a carousel) as Satori JSX.
/* eslint-disable @next/next/no-img-element -- Satori renders plain <img> */
import type { ReactElement, ReactNode } from "react";
import { C, T, dir, Logo, label, listingFacts, priceText, PermitCard, SampleStrip, CtaPill, Chip } from "./kit";
import { CreativeBlocked, type TemplateContext, type TemplateName, type ListingFacts, type Lang, type CreativeRequest } from "./types";
import type { Brand } from "@/lib/brand";

export type Slide = { el: ReactElement; role: string };

export const Root = ({ w, h, bg, children }: { w: number; h: number; bg: string; children: ReactNode }) => (
  <div style={{ display: "flex", position: "relative", width: w, height: h, background: bg, overflow: "hidden" }}>{children}</div>
);
export const Photo = ({ src, w, h, x = 0, y = 0 }: { src: string; w: number; h: number; x?: number; y?: number }) => (
  <img src={src} width={w} height={h} alt="" style={{ position: "absolute", left: x, top: y, width: w, height: h, objectFit: "cover" }} />
);
export const Shade = ({ w, h, css }: { w: number; h: number; css: string }) => (
  <div style={{ display: "flex", position: "absolute", left: 0, top: 0, width: w, height: h, backgroundImage: css }} />
);

const scaleOf = (w: number, h: number) => (w > h ? h / 700 : w / 1080);
const marked = (req: CreativeRequest) => !!(req.sample || req.preview);
const stripKind = (req: CreativeRequest) => (req.sample ? "sample" : "preview") as "sample" | "preview";

const TYPE_AR: Record<string, string> = {
  apartment: "شقة", villa: "فيلا", townhouse: "تاون هاوس", penthouse: "بنتهاوس", "commercial-property": "عقار تجاري",
  hotel: "فندق", "land/plot": "أرض", farm: "مزرعة",
};

/**
 * Headline for a listing: the written copy, else the source title. Website titles like "Large 1 BHK | … | Call Now"
 * are cut at the first "|". Arabic without title_ar is built ONLY from listing fields (type + area), never translated.
 */
export function listingHeadline(l: ListingFacts, req: CreativeRequest) {
  if (req.copy?.headline) return req.copy.headline;
  if (req.lang === "ar") {
    if (l.titleAr) return l.titleAr.split(/\s+\|\s+/)[0].trim();
    const kind = /^0$|^studio$/i.test(l.bedrooms ?? "") ? "استوديو" : TYPE_AR[l.type ?? ""];
    if (kind && l.area) return `${kind} في ${l.area}`;
    throw new CreativeBlocked("no_arabic_text", `"${l.title}" has no Arabic title. Arabic copy comes from the writer (8.4) or title_ar in rino_be.`);
  }
  return l.title.split(/\s+\|\s+/)[0].trim();
}
export const needsPermit = (l: ListingFacts | undefined, b: Brand) => !!l && l.market === "dubai" && b.permit.requiredForDubaiListings;
const qrSide = (b: Brand) => (b.permit.qrPosition.endsWith("right") ? "right" : "left");
const qrTop = (b: Brand) => b.permit.qrPosition.startsWith("top");
export const ctaText = (b: Brand, lang: Lang, override?: string) => override ?? (lang === "ar" ? "تواصل معنا عبر واتساب" : b.cta.text || "Message us on WhatsApp");
export const marketLabel = (l: ListingFacts, lang: Lang) => (l.market === "dubai" ? label(lang).dubai : label(lang).spain);

/** Rules checked before any listing creative is drawn (rules 3 and 4). */
export function guardListing(ctx: TemplateContext) {
  const l = ctx.req.listing;
  if (!l) throw new CreativeBlocked("no_listing", "This template needs a listing.");
  if (needsPermit(l, ctx.brand) && !l.permitNumber?.trim()) {
    throw new CreativeBlocked("permit_missing", `Dubai listing "${l.title}" has no DLD advertising permit number. Add the permit to the listing before making a post.`);
  }
  if (!l.photos.length) throw new CreativeBlocked("no_photos", `Listing "${l.title}" has no photos. Real listings must use real listing photos.`);
  if (ctx.req.background && !l.sample) throw new CreativeBlocked("ai_on_listing", "Listing creatives use the listing's own photos only, not generated backgrounds.");
  return l;
}

/** A row with the CTA and (for Dubai listings) the permit card on the side set in Settings → Brand. */
async function Footer({ ctx, l, s, cta }: { ctx: TemplateContext; l?: ListingFacts; s: number; cta?: string }) {
  const { brand, req } = ctx;
  const pill = await CtaPill({ text: ctaText(brand, req.lang, cta), lang: req.lang, scale: s });
  const permit = l && needsPermit(l, brand) && !qrTop(brand) ? <PermitCard l={l} brand={brand} scale={s} /> : null;
  if (!permit) return <div style={{ display: "flex", flexDirection: dir(req.lang).row }}>{pill}</div>;
  return (
    <div style={{ display: "flex", width: "100%", alignItems: "flex-end", justifyContent: "space-between", flexDirection: qrSide(brand) === "right" ? "row" : "row-reverse" }}>
      {pill}{permit}
    </div>
  );
}

async function Header({ ctx, l, s, right }: { ctx: TemplateContext; l?: ListingFacts; s: number; right?: ReactElement | null }) {
  const { brand, req, width } = ctx;
  const pad = 56 * s;
  const logo = await Logo({ width: 250 * s });
  const permitTop = l && needsPermit(l, brand) && qrTop(brand) ? <PermitCard l={l} brand={brand} scale={s} /> : null;
  const other = permitTop ?? right ?? null;
  const logoLeft = permitTop ? qrSide(brand) === "right" : req.lang !== "ar";
  return (
    <div style={{ position: "absolute", top: (marked(req) ? 58 : 0) * s + pad, left: pad, width: width - pad * 2, display: "flex", alignItems: "center", justifyContent: "space-between", flexDirection: logoLeft ? "row" : "row-reverse" }}>
      {logo}{other ?? <div style={{ display: "flex" }} />}
    </div>
  );
}

/* ───── 1. Listing hero ───── */
async function listingHero(ctx: TemplateContext): Promise<Slide[]> {
  const l = guardListing(ctx);
  const { req, width: w, height: h } = ctx;
  const s = scaleOf(w, h), lang = req.lang, d = dir(lang), pad = 56 * s;
  const facts = listingFacts(l, lang).slice(0, 3);
  const price = priceText(l, lang);
  const headline = listingHeadline(l, req);

  if (w > h) {
    // LinkedIn landscape: photo on one side, navy panel on the other. Permit sits at the bottom of the panel.
    const pw = Math.round(w * 0.56), panel = w - pw, ps = h / 627;
    const blocks = await Promise.all([
      T(l.area ?? "", lang, { size: 18 * ps, weight: 700, color: C.gold, maxWidth: panel - 80, upper: true, letterSpacing: lang === "en" ? 3 : 0, align: d.align }),
      T(headline, lang, { size: 34 * ps, weight: 700, font: "display", color: C.white, maxWidth: panel - 80, lineHeight: 1.15, align: d.align }),
      ...facts.map((f) => T(f.text, lang, { size: 19 * ps, color: C.white, maxWidth: panel - 80, align: d.align })),
      price ? T([price.label, price.value].filter(Boolean).join(" "), lang, { size: 26 * ps, weight: 700, font: "display", color: C.gold, maxWidth: panel - 80, align: d.align }) : null,
    ]);
    return [{ role: "image", el: (
      <Root w={w} h={h} bg={C.navy}>
        <Photo src={l.photos[0]} w={pw} h={h} x={lang === "ar" ? panel : 0} />
        <div style={{ position: "absolute", top: 0, left: lang === "ar" ? 0 : pw, width: panel, height: h, display: "flex", flexDirection: "column", justifyContent: "space-between", alignItems: d.start, padding: 40 * ps, paddingTop: (marked(req) ? 52 : 34) * ps }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 12 * ps, alignItems: d.start }}>
            {await Logo({ width: 170 * ps })}{blocks.filter(Boolean)}
          </div>
          {needsPermit(l, ctx.brand) ? <PermitCard l={l} brand={ctx.brand} scale={0.62 * ps} /> : await CtaPill({ text: ctaText(ctx.brand, lang), lang, scale: 0.75 * ps })}
        </div>
        {marked(req) && <SampleStrip width={w} scale={0.7 * ps} kind={stripKind(req)} />}
      </Root>
    ) }];
  }

  const [area, head, price1, price2, ...factEls] = await Promise.all([
    T(l.area ?? "", lang, { size: 26 * s, weight: 700, color: C.gold, maxWidth: w - pad * 2, upper: true, letterSpacing: lang === "en" ? 5 * s : 0, align: d.align }),
    T(headline, lang, { size: 66 * s, weight: 700, font: "display", color: C.white, maxWidth: w - pad * 2, lineHeight: 1.12, align: d.align }),
    price?.label ? T(price.label, lang, { size: 26 * s, color: C.goldSoft, maxWidth: 400 * s }) : null,
    price ? T(price.value, lang, { size: 58 * s, weight: 700, font: "display", color: C.gold, maxWidth: w - pad * 2 }) : null,
    ...facts.map((f) => T(f.text, lang, { size: 30 * s, weight: 600, color: C.white, maxWidth: 420 * s })),
  ]);
  const dot = (k: number) => <div key={`d${k}`} style={{ display: "flex", width: 8 * s, height: 8 * s, borderRadius: 99, background: C.gold }} />;
  return [{ role: "image", el: (
    <Root w={w} h={h} bg={C.navy}>
      <Photo src={l.photos[0]} w={w} h={h} />
      <Shade w={w} h={h} css="linear-gradient(180deg, rgba(11,29,58,0.55) 0%, rgba(11,29,58,0) 22%, rgba(11,29,58,0) 38%, rgba(11,29,58,0.9) 68%, rgba(11,29,58,0.97) 100%)" />
      {await Header({ ctx, l, s, right: await Chip({ text: marketLabel(l, lang), lang, scale: s }) })}
      <div style={{ position: "absolute", left: pad, bottom: pad, width: w - pad * 2, display: "flex", flexDirection: "column", alignItems: d.start, gap: 20 * s }}>
        {area}{head}
        <div style={{ display: "flex", flexDirection: d.row, alignItems: "center", gap: 18 * s, flexWrap: "wrap" }}>
          {factEls.flatMap((f, i) => (i ? [dot(i), <div key={i} style={{ display: "flex" }}>{f}</div>] : [<div key={i} style={{ display: "flex" }}>{f}</div>]))}
        </div>
        {price && <div style={{ display: "flex", flexDirection: d.row, alignItems: "baseline", gap: 14 * s, marginTop: 6 * s }}>{price1}{price2}</div>}
        <div style={{ display: "flex", width: "100%", height: 2 * s, background: "rgba(201,168,76,0.45)", margin: `${6 * s}px 0` }} />
        {await Footer({ ctx, l, s })}
      </div>
      {marked(req) && <SampleStrip width={w} scale={s} kind={stripKind(req)} />}
    </Root>
  ) }];
}

/* ───── 2. Listing carousel: cover + one fact per photo + CTA slide ───── */
async function listingCarousel(ctx: TemplateContext): Promise<Slide[]> {
  const l = guardListing(ctx);
  const { req, brand, width: w, height: h } = ctx;
  const s = scaleOf(w, h), lang = req.lang, d = dir(lang), pad = 56 * s;
  const facts = listingFacts(l, lang);
  const price = priceText(l, lang);
  const slides: Slide[] = [];

  // Cover: like the hero, with a "swipe" hint instead of the fact row.
  const cover = (await listingHero({ ...ctx, req: { ...req, size: "portrait" } }))[0];
  slides.push({ role: "slide-1", el: cover.el });

  const photoFacts = [...facts, ...(price ? [{ key: "price", text: [price.label, price.value].filter(Boolean).join(" ") }] : [])].slice(0, 6);
  const photos = l.photos.slice(1).length ? l.photos.slice(1) : l.photos;
  const n = Math.min(Math.max(3, Math.min(photoFacts.length, 6)), photoFacts.length || 3);
  for (let i = 0; i < n; i++) {
    const f = photoFacts[i];
    const big = f ? await T(f.text, lang, { size: 60 * s, weight: 700, font: "display", color: C.white, maxWidth: w - pad * 2, align: d.align }) : null;
    const idx = await T(`${i + 2} / ${n + 2}`, "en", { size: 22 * s, weight: 600, color: C.goldSoft, maxWidth: 200 * s });
    slides.push({ role: `slide-${i + 2}`, el: (
      <Root w={w} h={h} bg={C.navy}>
        <Photo src={photos[i % photos.length]} w={w} h={h} />
        <Shade w={w} h={h} css="linear-gradient(180deg, rgba(11,29,58,0) 55%, rgba(11,29,58,0.92) 100%)" />
        <div style={{ position: "absolute", top: (marked(req) ? 58 : 0) * s + pad, left: pad, width: w - pad * 2, display: "flex", flexDirection: d.row, justifyContent: "space-between" }}>
          {await Logo({ width: 190 * s })}
          <div style={{ display: "flex", background: "rgba(11,29,58,0.7)", borderRadius: 999, padding: `${8 * s}px ${18 * s}px` }}>{idx}</div>
        </div>
        <div style={{ position: "absolute", left: pad, bottom: pad, width: w - pad * 2, display: "flex", flexDirection: "column", alignItems: d.start, gap: 14 * s }}>
          <div style={{ display: "flex", width: 90 * s, height: 5 * s, background: C.gold }} />
          {big}
          {needsPermit(l, brand) && <div style={{ display: "flex", fontFamily: "Inter", fontSize: 20 * s, color: C.goldSoft }}>{`${brand.permit.label} ${l.permitNumber}`}</div>}
        </div>
        {marked(req) && <SampleStrip width={w} scale={s} kind={stripKind(req)} />}
      </Root>
    ) });
  }

  // Last slide: call to action.
  const lines = [brand.cta.whatsappNumber, l.market === "spain" ? brand.cta.spainWebsite : brand.cta.website].filter(Boolean);
  const [head, sub, ...contact] = await Promise.all([
    T(req.copy?.cta ?? (lang === "ar" ? "احجز معاينة خاصة" : "Book a private viewing"), lang, { size: 76 * s, weight: 700, font: "display", color: C.white, maxWidth: w - pad * 2, align: "center" }),
    T(listingHeadline(l, req), lang, { size: 30 * s, color: C.goldSoft, maxWidth: w - pad * 2, align: "center" }),
    ...lines.map((x) => T(x, "en", { size: 30 * s, weight: 600, color: C.white, maxWidth: w - pad * 2, align: "center" })),
  ]);
  slides.push({ role: `slide-${n + 2}`, el: (
    <Root w={w} h={h} bg={C.navy}>
      <Shade w={w} h={h} css="radial-gradient(900px 600px at 50% 0%, rgba(201,168,76,0.22) 0%, rgba(11,29,58,0) 70%)" />
      <div style={{ position: "absolute", left: pad, top: (marked(req) ? 58 : 0) * s + pad * 2, width: w - pad * 2, height: h - pad * 4, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "space-between" }}>
        {await Logo({ width: 380 * s })}
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 24 * s }}>
          {head}{sub}
          <div style={{ display: "flex", width: 120 * s, height: 4 * s, background: C.gold, margin: `${10 * s}px 0` }} />
          {await CtaPill({ text: ctaText(brand, lang), lang, scale: 1.15 * s })}
          {contact}
        </div>
        {needsPermit(l, brand) ? <PermitCard l={l} brand={brand} scale={s} /> : <div style={{ display: "flex" }} />}
      </div>
      {marked(req) && <SampleStrip width={w} scale={s} kind={stripKind(req)} />}
    </Root>
  ) });
  return slides;
}

/* ───── 3. Market insight: one big number + takeaway + source ───── */
async function marketInsight(ctx: TemplateContext): Promise<Slide[]> {
  const { req, width: w, height: h } = ctx;
  const c = req.copy ?? {};
  if (!c.bigNumber || !c.source) throw new CreativeBlocked("no_source", "A market insight needs a number and the source it comes from.");
  const s = scaleOf(w, h), lang = req.lang, d = dir(lang), pad = 72 * s;
  const [kicker, big, take, src] = await Promise.all([
    T(c.headline ?? "", lang, { size: 34 * s, weight: 600, color: C.goldInk, maxWidth: w - pad * 2, align: d.align }),
    T(c.bigNumber, "en", { size: 230 * s, weight: 700, font: "display", color: C.navy, maxWidth: w - pad * 2, lineHeight: 1 }),
    T(c.takeaway ?? "", lang, { size: 46 * s, weight: 600, color: C.navy, maxWidth: w - pad * 2, lineHeight: 1.25, align: d.align }),
    T(`${lang === "ar" ? "المصدر:" : "Source:"} ${c.source}`, lang, { size: 24 * s, color: C.muted, maxWidth: w - pad * 2, align: d.align }),
  ]);
  return [{ role: "image", el: (
    <Root w={w} h={h} bg={C.cream}>
      <Shade w={w} h={h} css="radial-gradient(800px 500px at 100% 0%, rgba(201,168,76,0.18) 0%, rgba(248,246,243,0) 70%)" />
      <div style={{ position: "absolute", left: pad, top: (marked(req) ? 58 : 0) * s + pad, width: w - pad * 2, height: h - pad * 2 - (marked(req) ? 58 : 0) * s, display: "flex", flexDirection: "column", justifyContent: "space-between", alignItems: d.start }}>
        <div style={{ display: "flex", width: "100%", flexDirection: d.row, justifyContent: "space-between", alignItems: "center" }}>
          {await Logo({ width: 260 * s, card: false })}
          {await Chip({ text: lang === "ar" ? "رؤية السوق" : "Market insight", lang, scale: s })}
        </div>
        <div style={{ display: "flex", flexDirection: "column", alignItems: d.start, gap: 26 * s }}>
          {kicker}{big}
          <div style={{ display: "flex", width: 140 * s, height: 6 * s, background: C.gold }} />
          {take}
        </div>
        <div style={{ display: "flex", flexDirection: "column", alignItems: d.start, gap: 22 * s, width: "100%" }}>
          <div style={{ display: "flex", width: "100%", height: 1, background: C.line }} />
          {src}
        </div>
      </div>
      {marked(req) && <SampleStrip width={w} scale={s} kind={stripKind(req)} />}
    </Root>
  ) }];
}

/* ───── 4. Tip / quote card (education). Attribution is a team, never a made-up person. ───── */
async function tipCard(ctx: TemplateContext): Promise<Slide[]> {
  const { req, brand, width: w, height: h } = ctx;
  const c = req.copy ?? {};
  if (!c.quote) throw new CreativeBlocked("no_text", "A tip card needs the tip text.");
  const s = scaleOf(w, h), lang = req.lang, d = dir(lang), pad = 80 * s;
  const [tip, who] = await Promise.all([
    T(c.quote, lang, { size: 54 * s, weight: 700, font: "display", color: C.white, maxWidth: w - pad * 2, lineHeight: 1.3, align: d.align }),
    c.attribution ? T(c.attribution, lang, { size: 28 * s, weight: 600, color: C.gold, maxWidth: w - pad * 2, align: d.align }) : null,
  ]);
  return [{ role: "image", el: (
    <Root w={w} h={h} bg={C.navy}>
      <Shade w={w} h={h} css="radial-gradient(700px 500px at 0% 100%, rgba(201,168,76,0.20) 0%, rgba(11,29,58,0) 70%)" />
      <div style={{ position: "absolute", left: pad, top: (marked(req) ? 58 : 0) * s + pad, width: w - pad * 2, height: h - pad * 2 - (marked(req) ? 58 : 0) * s, display: "flex", flexDirection: "column", justifyContent: "space-between", alignItems: d.start }}>
        {c.headline ? await Chip({ text: c.headline, lang, scale: s }) : <div style={{ display: "flex" }} />}
        <div style={{ display: "flex", flexDirection: "column", alignItems: d.start, gap: 18 * s }}>
          <div style={{ display: "flex", fontFamily: "Playfair", fontSize: 180 * s, color: C.gold, lineHeight: 0.8, height: 110 * s }}>{lang === "ar" ? "”" : "“"}</div>
          {tip}{who}
        </div>
        <div style={{ display: "flex", width: "100%", flexDirection: d.row, justifyContent: "space-between", alignItems: "center" }}>
          {await Logo({ width: 220 * s })}
          {await T(ctaText(brand, lang, c.cta), lang, { size: 26 * s, weight: 600, color: C.goldSoft, maxWidth: 520 * s, align: lang === "ar" ? "left" : "right" })}
        </div>
      </div>
      {marked(req) && <SampleStrip width={w} scale={s} kind={stripKind(req)} />}
    </Root>
  ) }];
}

/* ───── 4b. Tip list: "3 things to know…" (Spain Business Formation). Points come only from content/knowledge. ───── */
async function tipList(ctx: TemplateContext): Promise<Slide[]> {
  const { req, brand, width: w, height: h } = ctx;
  const c = req.copy ?? {};
  const points = (c.points ?? []).filter(Boolean).slice(0, 5);
  if (!c.headline || points.length < 2) throw new CreativeBlocked("no_points", "A tip list needs a title and at least 2 points from the knowledge files.");
  const s = scaleOf(w, h), lang = req.lang, d = dir(lang), pad = 76 * s;
  const head = await T(c.headline, lang, { size: (points.length > 3 ? 54 : 60) * s, weight: 700, font: "display", color: C.white, maxWidth: w - pad * 2, lineHeight: 1.15, align: d.align });
  const rows = await Promise.all(points.map(async (p, i) => {
    const txt = await T(p, lang, { size: 32 * s, weight: 600, color: C.white, maxWidth: w - pad * 2 - 110 * s, lineHeight: 1.3, align: d.align });
    return (
      <div key={i} style={{ display: "flex", flexDirection: d.row, alignItems: "flex-start", gap: 26 * s, width: "100%" }}>
        <div style={{ display: "flex", flexShrink: 0, width: 64 * s, height: 64 * s, borderRadius: 999, border: `${2 * s}px solid ${C.gold}`, alignItems: "center", justifyContent: "center", fontFamily: "Inter", fontWeight: 700, fontSize: 30 * s, color: C.gold }}>{String(i + 1)}</div>
        <div style={{ display: "flex", flex: 1, justifyContent: d.start, paddingTop: 8 * s }}>{txt}</div>
      </div>
    );
  }));
  const link = c.link ?? brand.cta.spainBusinessWebsite.replace(/^https?:\/\//, "");
  return [{ role: "image", el: (
    <Root w={w} h={h} bg={C.navy}>
      <Shade w={w} h={h} css="radial-gradient(800px 600px at 100% 0%, rgba(201,168,76,0.20) 0%, rgba(11,29,58,0) 70%)" />
      <div style={{ position: "absolute", left: pad, top: (marked(req) ? 58 : 0) * s + pad, width: w - pad * 2, height: h - pad * 2 - (marked(req) ? 58 : 0) * s, display: "flex", flexDirection: "column", justifyContent: "space-between", alignItems: d.start }}>
        <div style={{ display: "flex", flexDirection: "column", alignItems: d.start, gap: 26 * s, width: "100%" }}>
          {await Chip({ text: c.subline ?? (lang === "ar" ? "تأسيس الشركات في إسبانيا" : "Spain Business Formation"), lang, scale: s })}
          {head}
          <div style={{ display: "flex", width: 120 * s, height: 4 * s, background: C.gold, marginBottom: 24 * s }} />
          <div style={{ display: "flex", flexDirection: "column", gap: 34 * s, width: "100%" }}>{rows}</div>
        </div>
        <div style={{ display: "flex", width: "100%", flexDirection: d.row, justifyContent: "space-between", alignItems: "center" }}>
          {await Logo({ width: 220 * s })}
          {link ? await T(link, "en", { size: 28 * s, weight: 700, color: C.gold, maxWidth: 560 * s }) : <div style={{ display: "flex" }} />}
        </div>
      </div>
      {marked(req) && <SampleStrip width={w} scale={s} kind={stripKind(req)} />}
    </Root>
  ) }];
}

/* ───── 5. Story frame (1080×1920): keeps Instagram's top/bottom UI zones clear and leaves room for a sticker ───── */
async function storyFrame(ctx: TemplateContext): Promise<Slide[]> {
  const { req, brand, width: w, height: h } = ctx;
  const l = req.listing ? guardListing(ctx) : undefined;
  const photo = l?.photos[0] ?? req.background;
  if (!photo) throw new CreativeBlocked("no_photo", "A story needs a listing photo or an approved background image.");
  const s = w / 1080, lang = req.lang, d = dir(lang), pad = 64 * s;
  const c = req.copy ?? {};
  const [area, head, sub] = await Promise.all([
    l?.area ? Chip({ text: l.area, lang, scale: s }) : Promise.resolve(null),
    T(l ? listingHeadline(l, req) : (c.headline ?? ""), lang, { size: 80 * s, weight: 700, font: "display", color: C.white, maxWidth: w - pad * 2, lineHeight: 1.1, align: d.align }),
    c.subline ? T(c.subline, lang, { size: 36 * s, color: C.white, maxWidth: w - pad * 2, align: d.align }) : null,
  ]);
  const price = l ? priceText(l, lang) : null;
  return [{ role: "story", el: (
    <Root w={w} h={h} bg={C.navy}>
      <Photo src={photo} w={w} h={h} />
      <Shade w={w} h={h} css="linear-gradient(180deg, rgba(11,29,58,0.6) 0%, rgba(11,29,58,0) 16%, rgba(11,29,58,0) 42%, rgba(11,29,58,0.88) 62%, rgba(11,29,58,0.96) 100%)" />
      <div style={{ position: "absolute", top: (marked(req) ? 58 : 0) * s + 150 * s, left: pad, width: w - pad * 2, display: "flex", flexDirection: d.row }}>{await Logo({ width: 280 * s })}</div>
      {/* Text block grows upwards from just above the sticker area, so long headlines never reach it. */}
      <div style={{ position: "absolute", left: pad, bottom: h - 1400 * s, width: w - pad * 2, display: "flex", flexDirection: "column", alignItems: d.start, gap: 22 * s }}>
        {area}{head}{sub}
        {price && await T([price.label, price.value].filter(Boolean).join(" "), lang, { size: 44 * s, weight: 700, font: "display", color: C.gold, maxWidth: w - pad * 2, align: d.align })}
      </div>
      {/* Sticker area: add Instagram's link / WhatsApp sticker here when posting. */}
      <div style={{ position: "absolute", left: 160 * s, top: 1440 * s, width: 760 * s, height: 170 * s, display: "flex", alignItems: "center", justifyContent: "center", border: `${3 * s}px dashed rgba(255,255,255,0.7)`, borderRadius: 28 * s }}>
        {await T(ctaText(brand, lang, c.cta), lang, { size: 36 * s, weight: 700, color: C.white, maxWidth: 680 * s, align: "center" })}
      </div>
      {l && needsPermit(l, brand) && (
        <div style={{ position: "absolute", top: (qrTop(brand) ? 330 : 1630) * s, [qrSide(brand)]: pad, display: "flex" }}><PermitCard l={l} brand={brand} scale={0.8 * s} /></div>
      )}
      {marked(req) && <SampleStrip width={w} scale={s} kind={stripKind(req)} />}
    </Root>
  ) }];
}

/* ───── 6. Event / holiday greeting ───── */
async function greeting(ctx: TemplateContext): Promise<Slide[]> {
  const { req, width: w, height: h } = ctx;
  const c = req.copy ?? {};
  if (!c.headline) throw new CreativeBlocked("no_text", "A greeting needs its headline.");
  const s = scaleOf(w, h), lang = req.lang, pad = 90 * s;
  const [kick, head, sub] = await Promise.all([
    c.subline ? T(c.subline, lang, { size: 28 * s, weight: 700, color: C.gold, maxWidth: w - pad * 2, upper: true, letterSpacing: lang === "en" ? 6 * s : 0, align: "center" }) : null,
    T(c.headline, lang, { size: 92 * s, weight: 700, font: "display", color: C.white, maxWidth: w - pad * 2, lineHeight: 1.1, align: "center" }),
    c.takeaway ? T(c.takeaway, lang, { size: 34 * s, color: C.goldSoft, maxWidth: w - pad * 2, lineHeight: 1.35, align: "center" }) : null,
  ]);
  return [{ role: "image", el: (
    <Root w={w} h={h} bg={C.navy}>
      <Shade w={w} h={h} css="radial-gradient(700px 520px at 50% 45%, rgba(201,168,76,0.22) 0%, rgba(11,29,58,0) 70%)" />
      <div style={{ position: "absolute", left: 40 * s, top: 40 * s, width: w - 80 * s, height: h - 80 * s, display: "flex", border: `${2 * s}px solid rgba(201,168,76,0.6)`, borderRadius: 24 * s }} />
      <div style={{ position: "absolute", left: pad, top: (marked(req) ? 58 : 0) * s + pad, width: w - pad * 2, height: h - pad * 2 - (marked(req) ? 58 : 0) * s, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", width: 120 * s, height: 4 * s, background: C.gold, marginTop: 20 * s }} />
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 30 * s }}>{kick}{head}{sub}</div>
        {await Logo({ width: 300 * s })}
      </div>
      {marked(req) && <SampleStrip width={w} scale={s} kind={stripKind(req)} />}
    </Root>
  ) }];
}

export const TEMPLATES: Record<TemplateName, { label: string; sizes: string[]; run: (ctx: TemplateContext) => Promise<Slide[]> }> = {
  "listing-hero": { label: "Listing hero", sizes: ["portrait", "square", "linkedin"], run: listingHero },
  "listing-carousel": { label: "Listing carousel", sizes: ["portrait", "square"], run: listingCarousel },
  "market-insight": { label: "Market insight", sizes: ["portrait", "square", "story"], run: marketInsight },
  "tip-card": { label: "Tip / quote card", sizes: ["square", "portrait", "story"], run: tipCard },
  "tip-list": { label: "Tip list (Spain Business Formation)", sizes: ["portrait", "square"], run: tipList },
  "story-frame": { label: "Story frame", sizes: ["story"], run: storyFrame },
  greeting: { label: "Event / holiday greeting", sizes: ["square", "portrait", "story"], run: greeting },
};
