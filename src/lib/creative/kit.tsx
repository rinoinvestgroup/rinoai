// Shared building blocks for the built-in templates (Satori JSX: every element with children needs display:flex).
import type { ReactElement } from "react";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { arabicLines, hasArabic } from "./arabic";
import type { Brand } from "@/lib/brand";
import type { Lang, ListingFacts } from "./types";

/** Rino brand tokens (same values as globals.css, step 8.1). */
export const C = {
  navy: "#0B1D3A", navy2: "#132a4f", gold: "#C9A84C", goldSoft: "#E4CF8E", goldInk: "#8A6A1E",
  cream: "#F8F6F3", white: "#FFFFFF", muted: "#5A6578", line: "#E4E7EC", sample: "#C0392B",
};

export type TStyle = {
  size: number; color: string; maxWidth: number;
  weight?: 400 | 600 | 700; font?: "display" | "body"; lineHeight?: number; letterSpacing?: number; upper?: boolean;
  align?: "left" | "right" | "center";
};

/** Text block. Arabic goes through Pango (see arabic.ts); everything else is native Satori text. */
export async function T(text: string, lang: Lang, st: TStyle): Promise<ReactElement> {
  if (lang === "ar" || hasArabic(text)) {
    const { lines, lineHeight } = await arabicLines(text, {
      size: st.size * (st.font === "display" ? 1.0 : 0.96), weight: (st.weight ?? 400) >= 600 ? 700 : 400, color: st.color,
      maxWidth: st.maxWidth, lineHeight: Math.max(st.lineHeight ?? 1.3, 1.25),
    });
    const items = st.align === "center" ? "center" : st.align === "left" ? "flex-start" : "flex-end";
    // Each line image is taller than the line height we want; pull lines together with a negative margin.
    return (
      <div style={{ display: "flex", flexDirection: "column", alignItems: items }}>
        {lines.map((ln, i) => (
          // eslint-disable-next-line @next/next/no-img-element -- Satori renders <img>, not next/image
          <img key={i} src={ln.src} width={ln.width} height={ln.height} alt="" style={{ marginTop: i ? Math.round(lineHeight - ln.height) : 0 }} />
        ))}
      </div>
    );
  }
  // Playfair has old-style figures ("1,234" rises and falls); text with numbers uses Inter Bold so prices read cleanly.
  const playfair = st.font === "display" && !/\d[\d,.]{2,}|\d+\/\d+|\d{2,}/.test(text); // "3 things" keeps Playfair; "1,234" / "60/40" / "Q4 2027" don't
  return (
    <div style={{
      display: "flex", fontFamily: playfair ? "Playfair" : "Inter", fontSize: st.size, fontWeight: playfair ? (st.weight ?? 400) : st.font === "display" ? 700 : (st.weight ?? 400),
      color: st.color, maxWidth: st.maxWidth, lineHeight: st.lineHeight ?? 1.2, letterSpacing: st.letterSpacing ?? 0,
      textTransform: st.upper ? "uppercase" : "none", textAlign: st.align ?? "left",
    }}>{text}</div>
  );
}

/** Direction helpers so one layout serves both English (LTR) and Arabic (RTL). */
export const dir = (lang: Lang) => ({
  row: lang === "ar" ? ("row-reverse" as const) : ("row" as const),
  start: lang === "ar" ? ("flex-end" as const) : ("flex-start" as const),
  end: lang === "ar" ? ("flex-start" as const) : ("flex-end" as const),
  align: lang === "ar" ? ("right" as const) : ("left" as const),
});

let logoCache: Promise<{ logo: string; mark: string }> | null = null;
export function brandImages() {
  logoCache ??= (async () => {
    const pub = join(process.cwd(), "public");
    const app = join(process.cwd(), "src", "app");
    const [l, m] = await Promise.all([readFile(join(pub, "rino-logo.png")), readFile(join(app, "icon.png"))]);
    return { logo: `data:image/png;base64,${l.toString("base64")}`, mark: `data:image/png;base64,${m.toString("base64")}` };
  })();
  return logoCache;
}

/** The Rino Invest Group logo on a white card (the logo is navy + gold, so it needs a light base on photos). */
export async function Logo({ width, card = true }: { width: number; card?: boolean }) {
  const { logo } = await brandImages();
  const h = Math.round((width * 152) / 960);
  // eslint-disable-next-line @next/next/no-img-element -- Satori renders <img>, not next/image
  const img = <img src={logo} width={width} height={h} alt="" />;
  if (!card) return img;
  return <div style={{ display: "flex", background: C.white, padding: `${Math.round(h * 0.45)}px ${Math.round(h * 0.6)}px`, borderRadius: 999 }}>{img}</div>;
}

const L = {
  en: { from: "From", studio: "Studio", bed: "Bed", beds: "Beds", sqft: "sq ft", sqm: "m²", handover: "Handover", plan: "Payment plan", dubai: "DUBAI", spain: "SPAIN", swipe: "Swipe", sample: "SAMPLE DATA · NOT FOR PUBLISHING" },
  ar: { from: "تبدأ من", studio: "استوديو", bed: "غرفة نوم", beds: "غرف نوم", sqft: "قدم مربع", sqm: "متر مربع", handover: "التسليم", plan: "خطة الدفع", dubai: "دبي", spain: "إسبانيا", swipe: "اسحب", sample: "SAMPLE DATA · NOT FOR PUBLISHING" },
} as const;
export const label = (lang: Lang) => L[lang];

const n = (v: number) => new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }).format(v);

/** Bedrooms exactly as the source wrote them: "2" → "2 Beds", "1-2" → "1-2 Beds", "Studio" → "Studio", "3+maid" as is. */
function bedroomsText(v: string, lang: Lang) {
  const t = L[lang];
  const s = v.trim();
  if (/^0$|^studio$/i.test(s)) return t.studio;
  if (/^\d+(\s*[-–]\s*\d+)?$/.test(s)) return `${s.replace(/\s*[-–]\s*/, "-")} ${s === "1" ? t.bed : t.beds}`;
  return s;
}

/** Facts printed on listing creatives: built ONLY from listing fields, never from generated text (rule 2). */
export function listingFacts(l: ListingFacts, lang: Lang) {
  const t = L[lang];
  const facts: { key: string; text: string }[] = [];
  if (l.bedrooms) facts.push({ key: "bedrooms", text: bedroomsText(l.bedrooms, lang) });
  // Size only when the source states its unit; a bare number is never given a guessed unit.
  if (l.sizeSqm != null) facts.push({ key: "size", text: `${n(l.sizeSqm)} ${t.sqm}` });
  else if (l.sizeSqft != null) facts.push({ key: "size", text: `${n(l.sizeSqft)} ${t.sqft}` });
  if (l.handover) facts.push({ key: "handover", text: `${t.handover} ${l.handover}` });
  if (l.paymentPlan) facts.push({ key: "paymentPlan", text: `${t.plan} ${l.paymentPlan}` });
  return facts;
}

export function priceText(l: ListingFacts, lang: Lang) {
  if (l.price == null) return null;
  const cur = (l.currency ?? (l.market === "dubai" ? "AED" : "EUR")).toUpperCase();
  const num = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(l.price);
  // "From" only when the source marks the price as a starting price (samples keep it for layout).
  const from = l.priceFrom ?? !!l.sample;
  if (lang === "ar") return { label: from ? L.ar.from : "", value: `${num} ${cur === "AED" ? "درهم" : cur === "EUR" ? "يورو" : cur}` };
  return { label: from ? L.en.from : "", value: cur === "EUR" ? `€${num}` : `${cur} ${num}` };
}

/** Dubai advertising permit card: number + QR. Placed as a flex sibling, so nothing can overlap it. */
export function PermitCard({ l, brand, scale }: { l: ListingFacts; brand: Brand; scale: number }) {
  const qr = Math.round(Math.max(brand.permit.qrMinPx, 160) * scale);
  const showQr = brand.permit.qrRequired;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 16 * scale, background: C.white, borderRadius: 16 * scale, padding: 14 * scale }}>
      {showQr && (l.permitQrUrl
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={l.permitQrUrl} width={qr} height={qr} alt="" />
        : <div style={{ display: "flex", width: qr, height: qr, alignItems: "center", justifyContent: "center", border: `${3 * scale}px dashed ${C.sample}`, color: C.sample, fontFamily: "Inter", fontWeight: 700, fontSize: 22 * scale, textAlign: "center", padding: 8 * scale }}>{l.sample ? "SAMPLE QR" : "DLD QR NEEDED"}</div>)}
      <div style={{ display: "flex", flexDirection: "column", gap: 4 * scale, padding: showQr ? 0 : `${4 * scale}px ${10 * scale}px` }}>
        <div style={{ display: "flex", fontFamily: "Inter", fontSize: (showQr ? 18 : 22) * scale, color: C.muted, fontWeight: 600 }}>{brand.permit.label}</div>
        <div style={{ display: "flex", fontFamily: "Inter", fontSize: (showQr ? 26 : 34) * scale, color: C.navy, fontWeight: 700 }}>{l.permitNumber}</div>
      </div>
    </div>
  );
}

/**
 * Strip across the top: red "SAMPLE DATA" on layout tests, navy "PREVIEW · NOT APPROVED" on real data that hasn't
 * been approved. Approved items (8.6) render without it.
 */
export function SampleStrip({ width, scale, kind = "sample" }: { width: number; scale: number; kind?: "sample" | "preview" }) {
  return (
    <div style={{ position: "absolute", top: 0, left: 0, width, display: "flex", justifyContent: "center", background: kind === "sample" ? C.sample : C.navy, borderBottom: kind === "preview" ? `${2 * scale}px solid ${C.gold}` : "none", padding: `${8 * scale}px 0` }}>
      <div style={{ display: "flex", fontFamily: "Inter", fontWeight: 700, fontSize: 22 * scale, letterSpacing: 3 * scale, color: kind === "sample" ? C.white : C.gold }}>{kind === "sample" ? L.en.sample : "PREVIEW · NOT APPROVED FOR PUBLISHING"}</div>
    </div>
  );
}

/** Gold pill with the call to action (e.g. "Message us on WhatsApp"). */
export async function CtaPill({ text, lang, scale, dark = false }: { text: string; lang: Lang; scale: number; dark?: boolean }) {
  const inner = await T(text, lang, { size: 26 * scale, weight: 700, color: dark ? C.gold : C.navy, maxWidth: 640 * scale });
  return <div style={{ display: "flex", alignItems: "center", background: dark ? C.navy : C.gold, border: dark ? `${2 * scale}px solid ${C.gold}` : "none", borderRadius: 999, padding: `${16 * scale}px ${30 * scale}px` }}>{inner}</div>;
}

export async function Chip({ text, lang, scale }: { text: string; lang: Lang; scale: number }) {
  const ar = lang === "ar";
  const inner = await T(text, lang, { size: (ar ? 28 : 22) * scale, weight: 700, color: C.navy, maxWidth: 520 * scale, letterSpacing: ar ? 0 : 4 * scale, upper: true, lineHeight: 1.1 });
  return <div style={{ display: "flex", background: C.gold, borderRadius: 999, padding: `${(ar ? 6 : 10) * scale}px ${(ar ? 26 : 22) * scale}px` }}>{inner}</div>;
}
