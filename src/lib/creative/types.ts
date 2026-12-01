import type { Brand } from "@/lib/brand";

/** Output sizes from the Phase 8 brief. */
export const SIZES = {
  portrait: { width: 1080, height: 1350 }, // feed portrait
  square: { width: 1080, height: 1080 },
  story: { width: 1080, height: 1920 }, // story / reel cover
  linkedin: { width: 1200, height: 627 },
} as const;
export type SizeName = keyof typeof SIZES;
export type Lang = "en" | "ar";

/** The listing fields a template may print. Every number on a listing creative comes from here (rule 2). */
export type ListingFacts = {
  id: string;
  market: "dubai" | "spain";
  title: string;
  titleAr?: string | null; // Arabic title from the source, if any
  area: string | null;
  type: string | null;
  bedrooms: string | null; // as written by the source: "2", "1-2", "Studio", "3+maid"
  sizeText?: string | null; // as written by the source
  sizeSqft: number | null; // only when the source states the unit
  sizeSqm: number | null;
  price: number | null;
  priceFrom?: boolean; // source says the price is a starting price
  currency: string | null;
  handover: string | null;
  paymentPlan: string | null;
  photos: string[]; // URLs or data URIs: real listing photos only (rule 4)
  permitNumber: string | null;
  permitQrUrl: string | null;
  sample?: boolean; // true = layout test data, never publishable
};

/** Text written for a creative (by a person or, from 8.4, by Claude and then checked). Per language. */
export type CreativeCopy = {
  headline?: string;
  subline?: string;
  facts?: string[]; // short lines; listing facts are generated from ListingFacts instead
  bigNumber?: string; // market insight
  takeaway?: string;
  source?: string; // market insight source line (required for that template)
  quote?: string;
  attribution?: string; // never a made-up person (rule 4)
  cta?: string;
  points?: string[]; // tip list: each point must come from content/knowledge (no invented facts)
  link?: string; // printed web address, e.g. spain.rinoinvest.com
};

export type TemplateName = "listing-hero" | "listing-carousel" | "market-insight" | "tip-card" | "tip-list" | "story-frame" | "greeting";

export type CreativeRequest = {
  template: TemplateName;
  size: SizeName;
  lang: Lang;
  listing?: ListingFacts;
  copy?: CreativeCopy;
  background?: string; // optional abstract/illustrative image (URL or data URI); never for a real listing
  sample?: boolean; // layout test data: red "SAMPLE DATA" strip
  preview?: boolean; // real data, not approved yet: "PREVIEW · NOT APPROVED" strip
};

export type RenderedSlide = { png: Buffer; width: number; height: number; role: string };

export type TemplateContext = { brand: Brand; req: CreativeRequest; width: number; height: number };

/** A renderer that turns a request into one or more PNG slides (carousels return several). */
export interface CreativeProvider {
  name: "builtin" | "canva";
  available(): boolean;
  render(req: CreativeRequest, brand: Brand): Promise<RenderedSlide[]>;
}

/** Raised when a creative must not be produced, e.g. a Dubai listing without a permit number. */
export class CreativeBlocked extends Error {
  constructor(public code: string, message: string) { super(message); }
}
