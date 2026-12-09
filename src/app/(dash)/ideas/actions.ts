"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRole } from "@/lib/auth";
import { getBrand } from "@/lib/brand";
import { ComposeInput, makeMedia, saveComposed, writeAndCheck } from "@/lib/content/compose";
import { allPostReadyFacts } from "@/lib/content/knowledge";
import { ideaToComposeInput } from "@/lib/content/ideas";

/** Dismissed ideas stay in the table, so the same idea is never suggested again. */
export async function dismissIdeaAction(form: FormData) {
  await requireRole();
  await db.update(schema.ideas).set({ status: "dismissed" }).where(eq(schema.ideas.id, Number(form.get("id"))));
  revalidatePath("/ideas");
}

/** One click: idea → draft with image and captions (checked), then opens it in Create. Reels open in Create (need a video). */
export async function createDraftFromIdeaAction(form: FormData) {
  const me = await requireRole();
  const id = Number(form.get("id"));
  const idea = await db.query.ideas.findFirst({ where: eq(schema.ideas.id, id) });
  if (!idea) redirect("/ideas");
  const brand = await getBrand();
  const input = await ideaToComposeInput(idea, brand);
  if (!input) redirect(`/create?idea=${id}`);
  let itemId: number;
  try {
    const saved = await saveComposed(ComposeInput.parse(input), brand, me, await allPostReadyFacts());
    itemId = saved.id;
    await db.update(schema.contentItems).set({ why: idea.why }).where(eq(schema.contentItems.id, saved.id));
    await db.update(schema.ideas).set({ status: "used", itemId: saved.id }).where(eq(schema.ideas.id, id));
    await makeMedia(saved, brand);
    await writeAndCheck(saved, brand);
  } catch (e) {
    redirect(`/ideas?error=${encodeURIComponent((e as Error).message.slice(0, 200))}`);
  }
  revalidatePath("/", "layout");
  redirect(`/create?id=${itemId}`);
}
