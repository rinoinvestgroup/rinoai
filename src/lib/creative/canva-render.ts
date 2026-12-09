// Canva brand template → PNG slides: check fields → upload listing photos → autofill → export → download.
import { autofill, exportPng, templateDataset, uploadImage, type AutofillValue } from "@/lib/integrations/canva";
import { planFill, type FillContext } from "./canva-fill";

export type CanvaResult = { pngs: Buffer[]; designId: string; editUrl: string | null; pages: number };

export async function fillAndExport(templateId: string, ctx: FillContext, title: string, itemId?: number): Promise<CanvaResult> {
  const dataset = await templateDataset(templateId);
  if (!Object.keys(dataset).length) throw new Error("This Canva template has no data fields. In Canva, open it → Apps → Bulk create / Data autofill and connect fields, then publish it as a brand template.");
  const plan = planFill(dataset, ctx);
  if (plan.problems.length) throw new Error(`This Canva template can't be filled safely: ${plan.problems.join("; ")}. Rename the fields in Canva (names in Settings → Canva) or pick another template.`);

  const data: Record<string, AutofillValue> = {};
  for (const [f, text] of Object.entries(plan.text)) data[f] = { type: "text", text };
  // Same photo may fill several fields: upload it once.
  const uploaded = new Map<string, string>();
  for (const [f, url] of Object.entries(plan.images)) {
    if (!uploaded.has(url)) uploaded.set(url, await uploadImage(url, `TICK ${title}`.slice(0, 50)));
    data[f] = { type: "image", asset_id: uploaded.get(url)! };
  }

  const design = await autofill(templateId, title, data, itemId);
  const urls = await exportPng(design.id);
  const pngs: Buffer[] = [];
  for (const u of urls) {
    const r = await fetch(u, { signal: AbortSignal.timeout(60_000) });
    if (!r.ok) throw new Error(`Couldn't download the Canva export (${r.status}).`);
    pngs.push(Buffer.from(await r.arrayBuffer()));
  }
  return { pngs, designId: design.id, editUrl: design.urls?.edit_url ?? design.url ?? null, pages: design.page_count ?? urls.length };
}
