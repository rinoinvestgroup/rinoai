// Creative system entry point. Built-in renderer by default; Canva brand templates when set up (Settings → Canva).
import { ImageResponse } from "next/og";
import type { Brand } from "@/lib/brand";
import { satoriFonts } from "./fonts";
import { TEMPLATES } from "./templates";
import { preparePhotos } from "./photos";
import { SIZES, type CreativeProvider, type CreativeRequest, type RenderedSlide } from "./types";

export * from "./types";
export { TEMPLATES } from "./templates";

/** Built-in renderer: Rino templates in JSX → PNG with next/og (Satori + Resvg). No extra cost. */
export const builtin: CreativeProvider = {
  name: "builtin",
  available: () => true,
  async render(req: CreativeRequest, brand: Brand): Promise<RenderedSlide[]> {
    const tpl = TEMPLATES[req.template];
    if (!tpl) throw new Error(`Unknown template ${req.template}`);
    const { width, height } = SIZES[req.size];
    if (req.listing && !req.listing.sample) {
      // Real listing photos → JPEG data URIs (format-safe, faster). Photos that fail to load are dropped.
      req = { ...req, listing: { ...req.listing, photos: await preparePhotos(req.listing.photos) } };
    }
    const slides = await tpl.run({ brand, req, width, height });
    const fonts = await satoriFonts();
    return Promise.all(slides.map(async (sl) => {
      const res = new ImageResponse(sl.el, { width, height, fonts });
      return { png: Buffer.from(await res.arrayBuffer()), width, height, role: sl.role };
    }));
  },
};

/**
 * Canva (optional): brand templates are filled per content item in src/lib/content/render.ts (onImage.canvaTemplateId)
 * through src/lib/creative/canva-render.ts. This provider entry only reports whether Canva is set up.
 */
export const canva: CreativeProvider = {
  name: "canva",
  available: () => !!process.env.CANVA_CLIENT_ID && !!process.env.CANVA_CLIENT_SECRET && (process.env.CANVA_APP_TYPE ?? "service") === "service",
  async render() {
    throw new Error("Canva renders per item (pick a Canva template in Create). The built-in renderer is used here.");
  },
};

export function creativeProvider(prefer?: "builtin" | "canva"): CreativeProvider {
  return prefer === "canva" && canva.available() ? canva : builtin;
}

export async function renderCreative(req: CreativeRequest, brand: Brand, prefer?: "builtin" | "canva") {
  return creativeProvider(prefer).render(req, brand);
}
