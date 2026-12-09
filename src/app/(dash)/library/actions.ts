"use server";
import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { removeMedia } from "@/lib/library";

export async function deleteMediaAction(form: FormData) {
  await requireRole();
  const id = Number(form.get("id"));
  if (Number.isInteger(id)) await removeMedia(id);
  revalidatePath("/library");
}
