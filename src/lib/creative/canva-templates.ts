// Saved list of Canva brand templates and their fields (Settings → Canva → Refresh). Create reads this list, so the
// composer never waits for Canva.
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { listBrandTemplates, templateDataset } from "@/lib/integrations/canva";
import { CANVA_FIELDS } from "./canva-fill";

export type SavedTemplate = {
  id: string; title: string; thumb: string | null; viewUrl: string | null;
  fields: Record<string, string>; // field name → type
  unknown: string[]; // fields TICK can't fill (template can't be used until renamed)
  listing: boolean; // has listing fields (photo/price/permit…) → offered for listing posts, else for text templates
};
export type SavedTemplates = { at: string; templates: SavedTemplate[]; error?: string };

const KEY = "canva_templates";
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const KNOWN = new Set(CANVA_FIELDS.flatMap((f) => f.names));
const LISTING_ONLY = new Set(["price", "area", "location", "community", "bedrooms", "beds", "bed", "size", "type", "propertytype", "handover", "paymentplan"]);

export async function savedCanvaTemplates(): Promise<SavedTemplates | null> {
  const row = await db.query.settings.findFirst({ where: eq(schema.settings.key, KEY) });
  return (row?.value as SavedTemplates | undefined) ?? null;
}

/** Reads every brand template and its fields from Canva (free calls) and saves the list. */
export async function refreshCanvaTemplates(): Promise<SavedTemplates> {
  const list = await listBrandTemplates();
  const templates: SavedTemplate[] = [];
  for (const t of list.slice(0, 60)) {
    const ds = await templateDataset(t.id).catch(() => ({}));
    const fields = Object.fromEntries(Object.entries(ds).map(([k, v]) => [k, v.type]));
    const unknown = Object.entries(fields).filter(([k, type]) => {
      if (type !== "text" && type !== "image") return true;
      const n = norm(k);
      return !(KNOWN.has(n) || /^(photo|image)\d+$/.test(n) || /^(fact|point)\d$/.test(n) || n.includes("permit"));
    }).map(([k]) => k);
    const listing = Object.entries(fields).some(([k, type]) => type === "image" || LISTING_ONLY.has(norm(k)) || norm(k).includes("permit"));
    if (!Object.keys(fields).length) unknown.push("(no data fields: connect fields in Canva first)");
    templates.push({ id: t.id, title: t.title, thumb: t.thumbnail?.url ?? null, viewUrl: t.view_url ?? null, fields, unknown, listing });
  }
  const value: SavedTemplates = { at: new Date().toISOString(), templates };
  await db.insert(schema.settings).values({ key: KEY, value }).onConflictDoUpdate({ target: schema.settings.key, set: { value } });
  return value;
}
