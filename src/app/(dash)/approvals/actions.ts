"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { TZDate } from "@date-fns/tz";
import { requireRole } from "@/lib/auth";
import { getBrand } from "@/lib/brand";
import { TZ } from "@/lib/env";
import { approveAllClean, approveItem, fixItem, rescheduleItem, skipItem } from "@/lib/content/approve";

const back = (form: FormData) => {
  const to = String(form.get("back") ?? "/approvals");
  return to.startsWith("/") && !to.startsWith("//") ? to : "/approvals";
};
const done = (form: FormData, msg: string, ok = true): never => {
  revalidatePath("/", "layout");
  const to = back(form);
  redirect(`${to}${to.includes("?") ? "&" : "?"}${ok ? "ok" : "err"}=${encodeURIComponent(msg.slice(0, 300))}#${String(form.get("anchor") ?? "")}`);
};
const run = async (form: FormData, fn: () => Promise<string>) => {
  let msg: string, ok = true;
  try { msg = await fn(); } catch (e) { msg = (e as Error).message; ok = false; }
  done(form, msg, ok);
};
const id = (form: FormData) => Number(form.get("id"));
const me = async () => { const s = await requireRole(); return { uid: s.uid, role: s.role }; };

export async function approveAction(form: FormData) {
  const actor = await me();
  await run(form, async () => { const r = await approveItem(id(form), actor, await getBrand()); return `${r.trackingCode} approved.`; });
}

export async function approveCleanAction(form: FormData) {
  const actor = await me();
  await run(form, async () => {
    const r = await approveAllClean(actor, await getBrand());
    return `${r.approved} approved.${r.failed.length ? ` Not approved: ${r.failed.join(" · ")}` : ""}`;
  });
}

export async function fixAction(form: FormData) {
  const actor = await me();
  await run(form, async () => {
    const r = await fixItem(id(form), String(form.get("note") ?? ""), actor, await getBrand());
    return `${r.trackingCode} rewritten by ${r.writtenBy ?? "the writer"}. Check it again.`;
  });
}

/** Reschedule from the Approvals card (datetime-local in Dubai time) or the calendar (drag: new day, same time). */
export async function rescheduleAction(form: FormData) {
  const actor = await me();
  await run(form, async () => {
    const m = String(form.get("when") ?? "").match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
    if (!m) throw new Error("Pick a date and time.");
    const at = new TZDate(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], 0, TZ());
    await rescheduleItem(id(form), new Date(+at), actor);
    return "Moved.";
  });
}

export async function skipAction(form: FormData) {
  const actor = await me();
  await run(form, async () => { await skipItem(id(form), actor); return "Skipped. It won't be posted."; });
}

/** Calendar drag and drop: same time of day, new date (Dubai time). Returns an error message or null. */
export async function moveToDayAction(itemId: number, day: string): Promise<string | null> {
  const actor = await me();
  try {
    const { db, schema } = await import("@/db");
    const { eq } = await import("drizzle-orm");
    const item = await db.query.contentItems.findFirst({ where: eq(schema.contentItems.id, itemId) });
    if (!item?.scheduledAt) throw new Error("Item has no time.");
    const tz = TZ();
    const old = new TZDate(item.scheduledAt, tz);
    const m = day.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) throw new Error("Bad date.");
    await rescheduleItem(itemId, new Date(+new TZDate(+m[1], +m[2] - 1, +m[3], old.getHours(), old.getMinutes(), 0, tz)), actor);
    revalidatePath("/", "layout");
    return null;
  } catch (e) { return (e as Error).message; }
}
