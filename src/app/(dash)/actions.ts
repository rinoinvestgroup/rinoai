"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRole } from "@/lib/auth";
import { JOBS } from "@/jobs";
import { suggestIdeas } from "@/lib/content/ideas";

/** Dashboard → "Plan next week now". Same job as the Monday 07:00 run; skips a week that's already planned. */
export async function planWeekAction() {
  await requireRole("admin", "approver");
  const r = await JOBS["content-week"].run();
  revalidatePath("/", "layout");
  redirect(`/?planned=${encodeURIComponent(r.message ?? (r.ok ? "Done" : "Failed"))}`);
}

/** Dashboard / Ideas → "Suggest ideas". */
export async function suggestIdeasAction(form: FormData) {
  await requireRole();
  const topic = String(form.get("topic") ?? "").trim().slice(0, 200);
  const r = await suggestIdeas(10, topic);
  revalidatePath("/ideas");
  redirect(`/ideas?added=${r.added}&ai=${r.ai}`);
}

export async function markNotificationsReadAction() {
  await requireRole();
  await db.update(schema.notifications).set({ readAt: new Date() }).where(isNull(schema.notifications.readAt));
  revalidatePath("/");
}
