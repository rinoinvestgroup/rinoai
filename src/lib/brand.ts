import { z } from "zod";
import { db, schema } from "@/db";
import { eq } from "drizzle-orm";

/** Content Studio brand profile. Stored in `settings` under key "brand"; edited in Settings → Brand. */
export const PLATFORMS = ["instagram", "facebook", "linkedin", "tiktok", "youtube"] as const;
export type Platform = (typeof PLATFORMS)[number];
export const FORMATS = ["post", "carousel", "story", "reel"] as const;
export type Format = (typeof FORMATS)[number];
export const QR_POSITIONS = ["bottom-right", "bottom-left", "top-right", "top-left"] as const;

const perPlatform = <T extends z.ZodType>(t: T) => z.object({ instagram: t, facebook: t, linkedin: t, tiktok: t, youtube: t });

export const brandSchema = z.object({
  voice: z.string(),
  wordsToUse: z.array(z.string()),
  wordsToAvoid: z.array(z.string()),
  /** Management's priority order, highest first. The planner (8.4) gives more slots to the top of this list. */
  priorities: z.array(z.string()).default([]),
  pillars: z.array(z.object({ name: z.string().min(1), target: z.number().min(0).max(100) })),
  languages: perPlatform(z.array(z.string())),
  frequency: perPlatform(z.object({ post: z.number(), carousel: z.number(), story: z.number(), reel: z.number() })),
  bestTimes: perPlatform(z.array(z.string())),
  hashtags: perPlatform(z.array(z.string())),
  cta: z.object({
    whatsappNumber: z.string(), website: z.string(), spainWebsite: z.string(), text: z.string(),
    spainBusinessWebsite: z.string().default(""), // Spain Business Formation
  }),
  /** Rules Claude must follow when writing. Rule 5 of Phase 8. Must be checked by the Spain team. */
  regulatoryNotes: z.string(),
  /** Dubai advertising permit (Trakheesi) rules. Rule 3 of Phase 8. Must be confirmed by compliance before go-live. */
  permit: z.object({
    requiredForDubaiListings: z.boolean(),
    label: z.string(), // text printed before the number on the creative
    qrRequired: z.boolean(),
    qrPosition: z.enum(QR_POSITIONS),
    qrMinPx: z.number(),
    confirmedByCompliance: z.boolean(),
  }),
});
export type Brand = z.infer<typeof brandSchema>;

/** Placeholders only. Nothing here is a company fact; the team fills it in Settings → Brand. */
export const DEFAULT_BRAND: Brand = {
  voice: "Professional, warm and clear. Confident but never pushy. Short sentences. Facts first, no hype.",
  wordsToUse: [],
  wordsToAvoid: ["guaranteed returns", "risk-free", "best investment", "act now"],
  // Management's order (2026-12-01)
  priorities: ["Spain Business Formation", "Spain Properties", "Dubai Properties", "Rino Invest"],
  pillars: [
    { name: "Spain business formation & Spain investment education", target: 35 },
    { name: "Spain properties", target: 25 },
    { name: "Dubai properties", target: 20 },
    { name: "Market insight", target: 10 },
    { name: "Team / company", target: 10 },
  ],
  languages: { instagram: ["en", "ar"], facebook: ["en"], linkedin: ["en"], tiktok: ["en"], youtube: ["en"] },
  // Scope reset default (docs/SCOPE-RESET.md Step 4): Instagram 4 posts + 3 stories + 1 reel, Facebook 3 posts,
  // LinkedIn 2 posts, TikTok 2 reels, YouTube 1 short. "post" counts feed posts of any kind (single image or carousel);
  // "reel" on YouTube = a Short. A reel can go to several platforms (same video).
  frequency: {
    instagram: { post: 4, carousel: 0, story: 3, reel: 1 },
    facebook: { post: 3, carousel: 0, story: 0, reel: 0 },
    linkedin: { post: 2, carousel: 0, story: 0, reel: 0 },
    tiktok: { post: 0, carousel: 0, story: 0, reel: 2 },
    youtube: { post: 0, carousel: 0, story: 0, reel: 1 },
  },
  bestTimes: { instagram: ["12:00", "19:30"], facebook: ["12:00", "19:30"], linkedin: ["08:30", "12:30"], tiktok: ["19:00", "21:00"], youtube: ["17:00"] },
  hashtags: { instagram: [], facebook: [], linkedin: [], tiktok: [], youtube: [] },
  cta: { whatsappNumber: "", website: "", spainWebsite: "", text: "Message us on WhatsApp", spainBusinessWebsite: "https://spain.rinoinvest.com" },
  regulatoryNotes: [
    "SPAIN: Spain ended its \"golden visa\" (residency through property investment) in 2025. Never promote, mention or imply a golden visa or residency-by-property-investment route for Spain. For residency or investment questions, say our Spain team can explain the current options. [To be checked by the Spain team]",
    "DUBAI: every post about a specific Dubai property must show its DLD advertising permit (Trakheesi) number and, where required, its QR code. [To be confirmed by compliance]",
    "Never state or imply guaranteed returns, yields or price growth.",
  ].join("\n\n"),
  permit: {
    requiredForDubaiListings: true,
    label: "DLD Permit No.",
    qrRequired: false, // owner 2026-12-01: permit number only, no QR until compliance says otherwise
    qrPosition: "bottom-right",
    qrMinPx: 160,
    confirmedByCompliance: false,
  },
};

export async function getBrand(): Promise<Brand> {
  const row = await db.query.settings.findFirst({ where: eq(schema.settings.key, "brand") });
  const raw = { ...((row?.value ?? {}) as Record<string, unknown>) };
  // Platforms added later (TikTok, YouTube) get their defaults inside per-platform settings saved before they existed.
  for (const k of ["languages", "frequency", "bestTimes", "hashtags"] as const) {
    if (raw[k] && typeof raw[k] === "object") raw[k] = { ...DEFAULT_BRAND[k], ...(raw[k] as object) };
  }
  const parsed = brandSchema.partial().safeParse(raw);
  if (!parsed.success) return DEFAULT_BRAND;
  // Keep only the fields that were actually saved, so fields added later get their defaults.
  const saved = Object.fromEntries(Object.entries(parsed.data).filter(([k]) => k in raw)) as Partial<Brand>;
  const rawCta = (raw.cta ?? {}) as Record<string, unknown>;
  const cta = Object.fromEntries(Object.entries(saved.cta ?? {}).filter(([k]) => k in rawCta));
  return { ...DEFAULT_BRAND, ...saved, cta: { ...DEFAULT_BRAND.cta, ...cta } };
}

export async function saveBrand(brand: Brand) {
  const value = brandSchema.parse(brand);
  await db.insert(schema.settings).values({ key: "brand", value })
    .onConflictDoUpdate({ target: schema.settings.key, set: { value } });
  return value;
}
