"use server";
import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRole } from "@/lib/auth";

/** Dismissed ideas stay in the table, so the same idea is never suggested again. */
export async function dismissIdeaAction(form: FormData) {
  await requireRole();
  await db.update(schema.ideas).set({ status: "dismissed" }).where(eq(schema.ideas.id, Number(form.get("id"))));
  revalidatePath("/ideas");
}
