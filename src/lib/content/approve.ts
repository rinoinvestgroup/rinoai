// Approvals (Step 5). Rule 1: only approvers/admins approve, never with blocking flags; every action is logged
// (content_events keeps the previous captions/time, so history is never lost). Nothing here publishes.
import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Brand } from "@/lib/brand";
import { canApprove, type Role } from "@/lib/roles";
import { checkItem } from "./check";
import { logEvent, processItem } from "./week";

type Item = typeof schema.contentItems.$inferSelect;
export type Actor = { uid: number; role: Role };

export const WAITING = ["needs_review", "changes_requested"];
const LOCKED = ["publishing", "published"];
/** Brand-level reminders that appear on every item; they don't stop "Approve all clean items". */
export const STANDING_FLAGS = ["no_whatsapp", "permit_unconfirmed", "arabic_check"];

async function load(id: number) {
  const row = await db.query.contentItems.findFirst({ where: eq(schema.contentItems.id, id) });
  if (!row) throw new Error("Item not found.");
  return row;
}

/** Clean = no blocking flag and no warning other than the standing Brand reminders. */
export const isClean = (i: Item) => !!i.compliance && i.compliance.flags.every((f) => !f.blocking && STANDING_FLAGS.includes(f.code));

export async function approveItem(id: number, actor: Actor, brand: Brand): Promise<Item> {
  if (!canApprove(actor.role)) throw new Error("Only approvers and admins can approve.");
  const item = await load(id);
  if (!WAITING.includes(item.status)) throw new Error(`This item is "${item.status}", not waiting for approval.`);
  if (!item.scheduledAt) throw new Error("Pick a time first.");
  if (+item.scheduledAt < Date.now()) throw new Error("Its time has passed. Reschedule it first.");
  const assets = await db.select({ id: schema.contentAssets.id }).from(schema.contentAssets).where(eq(schema.contentAssets.itemId, id)).limit(1);
  if (!assets.length) throw new Error("No image or video yet.");
  const missing = item.platforms.filter((p) => !item.captions?.[p]?.trim());
  if (missing.length) throw new Error(`Missing captions: ${missing.join(", ")}.`);
  // Check again right now (data may have changed since the item was made).
  const compliance = await checkItem(item, brand);
  const blocking = compliance.flags.filter((f) => f.blocking);
  if (blocking.length) {
    await db.update(schema.contentItems).set({ compliance, updatedAt: new Date() }).where(eq(schema.contentItems.id, id));
    throw new Error(`Can't approve: ${blocking.map((f) => f.message).join(" ")}`);
  }
  const [row] = await db.update(schema.contentItems).set({ status: "approved", approvedBy: actor.uid, approvedAt: new Date(), compliance, updatedAt: new Date() })
    .where(and(eq(schema.contentItems.id, id), inArray(schema.contentItems.status, WAITING))).returning();
  if (!row) throw new Error("Someone changed this item meanwhile. Reload.");
  await logEvent(id, String(actor.uid), "approved");
  return row;
}

/** Approves every waiting item that is clean. Returns how many were approved and which failed. */
export async function approveAllClean(actor: Actor, brand: Brand) {
  if (!canApprove(actor.role)) throw new Error("Only approvers and admins can approve.");
  const waiting = await db.select().from(schema.contentItems).where(inArray(schema.contentItems.status, WAITING));
  let approved = 0;
  const failed: string[] = [];
  for (const it of waiting.filter((i) => isClean(i) && i.scheduledAt && +i.scheduledAt > Date.now())) {
    try { await approveItem(it.id, actor, brand); approved++; } catch (e) { failed.push(`${it.trackingCode}: ${(e as Error).message}`); }
  }
  return { approved, failed };
}

/** "Fix": the AI rewrites only this item's captions following the note (history kept), then it waits for approval again. */
export async function fixItem(id: number, note: string, actor: Actor, brand: Brand) {
  const clean = note.trim().slice(0, 1000);
  if (!clean) throw new Error("Type what to change.");
  const item = await load(id);
  if (LOCKED.includes(item.status)) throw new Error("Already published; it can't be changed.");
  const [marked] = await db.update(schema.contentItems).set({ status: "changes_requested", reviewerNotes: clean, approvedBy: null, approvedAt: null, updatedAt: new Date() })
    .where(eq(schema.contentItems.id, id)).returning();
  await logEvent(id, String(actor.uid), "fix_requested", { note: clean });
  return processItem(marked, brand, { reviewerNote: clean, actor: String(actor.uid) });
}

/** Moves an item to a new time. Approved items stay approved (same content); the old time is kept in the history. */
export async function rescheduleItem(id: number, at: Date, actor: Actor) {
  if (Number.isNaN(+at)) throw new Error("That time isn't valid.");
  if (+at < Date.now() + 5 * 60e3) throw new Error("Pick a time in the future.");
  const item = await load(id);
  if (LOCKED.includes(item.status)) throw new Error("Already published; it can't be moved.");
  await db.update(schema.contentItems).set({ scheduledAt: at, updatedAt: new Date() }).where(eq(schema.contentItems.id, id));
  await logEvent(id, String(actor.uid), "rescheduled", { from: item.scheduledAt?.toISOString() ?? null, to: at.toISOString() });
}

/** "Skip": the item won't be posted (status rejected, shown as Skipped). It stays in the history. */
export async function skipItem(id: number, actor: Actor) {
  const item = await load(id);
  if (LOCKED.includes(item.status)) throw new Error("Already published.");
  await db.update(schema.contentItems).set({ status: "rejected", approvedBy: null, approvedAt: null, updatedAt: new Date() }).where(eq(schema.contentItems.id, id));
  await logEvent(id, String(actor.uid), "skipped", { from: item.status });
}
