"use server";
import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRole } from "@/lib/auth";
import { getBrand } from "@/lib/brand";
import { ComposeInput, makeMedia, recheck, saveCaptions, saveComposed, submitForApproval, writeAndCheck } from "@/lib/content/compose";
import { allPostReadyFacts } from "@/lib/content/knowledge";
import { viewOf, type ComposerItem } from "@/lib/content/composer-view";

type Item = typeof schema.contentItems.$inferSelect;
export type ActionResult = { ok: true; item: ComposerItem; note?: string } | { ok: false; error: string; item?: ComposerItem };

const fail = (e: unknown, item?: ComposerItem): ActionResult => {
  const err = e as { issues?: { message: string }[]; message?: string };
  return { ok: false, error: err.issues?.[0]?.message ?? err.message ?? String(e), item };
};

/**
 * "Make it" / "Update image": saves the composer's choices, makes the image(s), and (unless keepCaptions)
 * writes captions with the AI chain or templates, then runs the checker.
 */
export async function composeAction(raw: unknown, opts: { keepCaptions?: boolean; ideaId?: number } = {}): Promise<ActionResult> {
  const me = await requireRole();
  const brand = await getBrand();
  let saved: Item;
  try {
    saved = await saveComposed(ComposeInput.parse(raw), brand, me, await allPostReadyFacts());
  } catch (e) { return fail(e); }
  if (opts.ideaId) await db.update(schema.ideas).set({ status: "used", itemId: saved.id }).where(eq(schema.ideas.id, opts.ideaId));
  try {
    await makeMedia(saved, brand);
  } catch (e) {
    revalidatePath("/", "layout");
    return fail(new Error(`Saved, but the image couldn't be made: ${(e as Error).message}`), await viewOf(saved));
  }
  if (opts.keepCaptions && Object.keys(saved.captions ?? {}).length) {
    const row = await recheck(saved, brand);
    revalidatePath("/", "layout");
    return { ok: true, item: await viewOf(row) };
  }
  const { item, aiNote } = await writeAndCheck(saved, brand);
  revalidatePath("/", "layout");
  return { ok: true, item: await viewOf(item), note: aiNote ?? undefined };
}

async function load(id: number) {
  const row = await db.query.contentItems.findFirst({ where: eq(schema.contentItems.id, id) });
  if (!row) throw new Error("Item not found.");
  return row;
}

export async function rewriteCaptionsAction(id: number): Promise<ActionResult> {
  await requireRole();
  try {
    const { item, aiNote } = await writeAndCheck(await load(id), await getBrand());
    revalidatePath("/", "layout");
    return { ok: true, item: await viewOf(item), note: aiNote ?? undefined };
  } catch (e) { return fail(e); }
}

export async function saveCaptionsAction(id: number, captions: Record<string, string>, hashtags: Record<string, string[]>): Promise<ActionResult> {
  const me = await requireRole();
  try {
    const row = await saveCaptions(await load(id), captions, hashtags, await getBrand(), me.uid);
    revalidatePath("/", "layout");
    return { ok: true, item: await viewOf(row) };
  } catch (e) { return fail(e); }
}

export async function submitAction(id: number, captions: Record<string, string>, hashtags: Record<string, string[]>): Promise<ActionResult> {
  const me = await requireRole();
  const brand = await getBrand();
  try {
    const edited = await saveCaptions(await load(id), captions, hashtags, brand, me.uid);
    const row = await submitForApproval(edited, brand, me.uid);
    revalidatePath("/", "layout");
    return { ok: true, item: await viewOf(row), note: "Sent for approval." };
  } catch (e) { return fail(e); }
}
