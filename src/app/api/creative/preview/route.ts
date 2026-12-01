import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getBrand } from "@/lib/brand";
import { builtin, CreativeBlocked, TEMPLATES, SIZES, type TemplateName, type SizeName, type Lang } from "@/lib/creative";
import { sampleListings, SAMPLE_COPY } from "@/lib/creative/samples";

export const dynamic = "force-dynamic";

const COPY: Record<TemplateName, keyof typeof SAMPLE_COPY> = {
  "listing-hero": "heroDubai", "listing-carousel": "heroDubai", "market-insight": "insight",
  "tip-card": "tip", "tip-list": "tipList", "story-frame": "story", greeting: "greeting",
};

/** Preview a template with SAMPLE data: /api/creative/preview?t=listing-hero&lang=ar&size=portrait&market=spain&slide=1 */
export async function GET(req: Request) {
  const s = await getSession();
  if (!s || !["head", "marketing", "content"].includes(s.role)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const u = new URL(req.url);
  const t = (u.searchParams.get("t") ?? "listing-hero") as TemplateName;
  if (!TEMPLATES[t]) return NextResponse.json({ error: `Templates: ${Object.keys(TEMPLATES).join(", ")}` }, { status: 400 });
  const lang: Lang = u.searchParams.get("lang") === "ar" ? "ar" : "en";
  const sizeParam = u.searchParams.get("size") as SizeName | null;
  const size = sizeParam && sizeParam in SIZES ? sizeParam : (TEMPLATES[t].sizes[0] as SizeName);
  const { dubai, spain } = await sampleListings();
  const spainPick = u.searchParams.get("market") === "spain";
  try {
    const slides = await builtin.render({
      template: t, size, lang, sample: true,
      listing: t.startsWith("listing") || t === "story-frame" ? (spainPick ? spain : dubai) : undefined,
      copy: SAMPLE_COPY[spainPick && t.startsWith("listing") ? "heroSpain" : COPY[t]][lang],
    }, await getBrand());
    const i = Math.min(slides.length, Math.max(1, Number(u.searchParams.get("slide")) || 1)) - 1;
    return new Response(new Uint8Array(slides[i].png), { headers: { "content-type": "image/png", "cache-control": "no-store", "x-slides": String(slides.length) } });
  } catch (e) {
    if (e instanceof CreativeBlocked) return NextResponse.json({ blocked: e.code, message: e.message }, { status: 422 });
    throw e;
  }
}
