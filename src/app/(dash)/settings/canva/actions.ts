"use server";
import { revalidatePath } from "next/cache";
import { and, desc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRole } from "@/lib/auth";
import { getBrand } from "@/lib/brand";
import { canvaToken } from "@/lib/integrations/canva";
import { refreshCanvaTemplates, savedCanvaTemplates } from "@/lib/creative/canva-templates";
import { fillAndExport } from "@/lib/creative/canva-render";
import { listingFacts } from "@/lib/listings/facts";
import { postReadyFacts } from "@/lib/content/knowledge";
import { putFile } from "@/lib/storage";

export type CanvaTest = { at: string; ok: boolean; message: string; templates?: number };
export type CanvaTemplateTest = {
  at: string; templateId: string; title: string; ok: boolean; message: string;
  images: string[]; editUrl: string | null; usedListing: string | null; credits: number;
};

async function save(key: string, value: unknown) {
  await db.insert(schema.settings).values({ key, value }).onConflictDoUpdate({ target: schema.settings.key, set: { value } });
}

/** Settings → Canva → Test connection: gets a token and refreshes the brand-template list (free calls). */
export async function testCanvaAction() {
  await requireRole("admin", "approver");
  let r: CanvaTest;
  try {
    await canvaToken(true);
    const list = await refreshCanvaTemplates();
    r = { at: new Date().toISOString(), ok: true, message: `Connected. ${list.templates.length} brand template${list.templates.length === 1 ? "" : "s"} found.`, templates: list.templates.length };
  } catch (e) {
    r = { at: new Date().toISOString(), ok: false, message: (e as Error).message };
  }
  await save("canva_test", r);
  revalidatePath("/settings/canva");
}

/** Fills one template with real data (a real listing, or knowledge facts) and exports it. Uses Canva API credits. */
export async function testTemplateAction(form: FormData) {
  await requireRole("admin", "approver");
  const id = String(form.get("templateId") ?? "");
  const tpl = (await savedCanvaTemplates())?.templates.find((t) => t.id === id);
  const brand = await getBrand();
  const base: CanvaTemplateTest = { at: new Date().toISOString(), templateId: id, title: tpl?.title ?? id, ok: false, message: "", images: [], editUrl: null, usedListing: null, credits: 0 };
  try {
    if (!tpl) throw new Error("Template not in the saved list. Press Test connection first.");
    if (tpl.unknown.length) throw new Error(`Rename these fields in Canva first: ${tpl.unknown.join(", ")}`);
    let ctx: Parameters<typeof fillAndExport>[1] = { brand, trackingCode: "TK-TEST" };
    if (tpl.listing) {
      // A real listing: Dubai (with permit) when the template has a permit field, else Spain. Approved, with photos.
      const wantsPermit = Object.keys(tpl.fields).some((f) => f.toLowerCase().includes("permit"));
      const L = schema.listingsCache;
      const [l] = await db.select().from(L).where(and(
        sql`${L.status} like 'approved%'`, sql`jsonb_array_length(${L.photos}) >= 1`,
        wantsPermit ? sql`${L.market} = 'dubai' and ${L.permitNumber} is not null` : eq(L.market, "spain"),
      )).orderBy(desc(sql`raw->>'createdAt'`)).limit(1);
      if (!l) throw new Error("No approved listing with photos to test with.");
      ctx = { ...ctx, listing: listingFacts(l) };
      base.usedListing = `${l.title.split(/\s+\|\s+/)[0]} (${l.market === "dubai" ? `Dubai, permit ${l.permitNumber}` : "Spain"})`;
    } else {
      const facts = (await postReadyFacts("spain-business-formation.md")).slice(0, 3);
      ctx = { ...ctx, onImage: { headline: "3 things to know before opening a company in Spain", subline: "Spain Business Formation", facts, source: brand.cta.spainBusinessWebsite.replace(/^https?:\/\//, "") } };
    }
    const r = await fillAndExport(id, ctx, `TICK test ${tpl.title}`);
    for (const [i, png] of r.pngs.entries()) base.images.push((await putFile(`canva-test/${id}-${i + 1}.png`, png, "image/png")).url);
    Object.assign(base, { ok: true, message: `Filled and exported ${r.pngs.length} page${r.pngs.length === 1 ? "" : "s"}.`, editUrl: r.editUrl, credits: r.pages * 10 });
  } catch (e) {
    base.message = (e as Error).message;
  }
  await save("canva_template_test", base);
  revalidatePath("/settings/canva");
}
