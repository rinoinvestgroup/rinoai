// Weekly pipeline: plan → write captions → compliance check → render images. Items end in "needs_review".
// Nothing here publishes: publishing needs status "approved" + approved_by (rule 1, see src/lib/publish).
import { and, eq, ne } from "drizzle-orm";
import { db, schema } from "@/db";
import { getBrand, type Brand } from "@/lib/brand";
import { buildWeekPlan, weekToPlan, ymd } from "./plan";
import { writeItem } from "./write";
import { checkItem } from "./check";
import { renderItem } from "./render";
import { ffmpegAvailable } from "@/lib/creative/ffmpeg";

type Item = typeof schema.contentItems.$inferSelect;

export async function logEvent(itemId: number | null, actor: string, action: string, detail?: unknown) {
  await db.insert(schema.contentEvents).values({ itemId, actor, action, detail: detail ?? null });
}

/** Writes (or rewrites with a reviewer note), checks and renders one item. */
export async function processItem(item: Item, brand: Brand, opts: { reviewerNote?: string; actor?: string } = {}) {
  const errors: string[] = [];
  const notes: string[] = [];
  let next: Item = item;
  try {
    // AI chain first, template captions if no model answers (never blocks).
    const w = await writeItem(item, brand, { reviewerNote: opts.reviewerNote });
    [next] = await db.update(schema.contentItems).set({ captions: w.captions, hashtags: w.hashtags, cta: w.cta, hook: w.hook, writtenBy: w.writer, updatedAt: new Date() })
      .where(eq(schema.contentItems.id, item.id)).returning();
    if (w.aiNote) notes.push(w.aiNote);
    await logEvent(item.id, opts.reviewerNote ? opts.actor ?? "ai" : "ai", opts.reviewerNote ? "revised" : "generated", { writer: w.writer, previous: opts.reviewerNote ? item.captions : undefined, note: opts.reviewerNote });
  } catch (e) {
    errors.push(`Writer: ${(e as Error).message}`);
  }
  // Reels are made from photos/slides (auto-reel) when the video tools are installed; otherwise they stay drafts
  // until a video is uploaded in Create.
  const media = next.onImage?.media;
  const needsVideo = (next.format === "reel" || next.format === "video") && media !== "library" && !(media === "auto-reel" && ffmpegAvailable());
  try {
    if (!opts.reviewerNote && !needsVideo) await renderItem(next, brand); // the image only depends on data, so a caption fix doesn't re-render
  } catch (e) {
    errors.push(`${media === "auto-reel" ? "Reel" : "Image"}: ${(e as Error).message}`);
  }
  const compliance = await checkItem(next, brand);
  for (const msg of errors) compliance.flags.push({ code: "pipeline_error", message: msg, blocking: true });
  for (const msg of notes) compliance.flags.push({ code: "ai_fallback", message: `Template captions. ${msg.slice(0, 300)}`, blocking: false });
  const hasCaptions = Object.keys(next.captions ?? {}).length > 0;
  [next] = await db.update(schema.contentItems).set({
    compliance, status: hasCaptions && !compliance.flags.some((f) => f.code === "needs_video") ? "needs_review" : "draft", error: errors.join(" · ") || null, updatedAt: new Date(),
  }).where(eq(schema.contentItems.id, item.id)).returning();
  return next;
}

/** Plans and prepares a week. Skips if that week already has items (unless `replaceDrafts`). */
export async function generateWeek(opts: { now?: Date; replaceDrafts?: boolean } = {}) {
  const brand = await getBrand();
  const weekStart = weekToPlan(opts.now);
  const week = ymd(weekStart);
  // Only the weekly plan's own items count (posts made in Create don't stop the plan).
  const existing = await db.select().from(schema.contentItems).where(and(eq(schema.contentItems.planWeek, week), eq(schema.contentItems.createdBy, "ai"), ne(schema.contentItems.status, "rejected")));
  if (existing.length && !opts.replaceDrafts) return { week, created: 0, skipped: true, items: existing, problems: [] as string[] };
  if (existing.length && opts.replaceDrafts) {
    // Only items nobody has approved yet are replaced.
    for (const it of existing.filter((x) => ["idea", "draft", "needs_review", "changes_requested"].includes(x.status))) {
      await db.delete(schema.contentItems).where(eq(schema.contentItems.id, it.id));
    }
  }
  const { items, problems } = await buildWeekPlan(brand, weekStart);
  const created = items.length ? await db.insert(schema.contentItems).values(items).onConflictDoNothing().returning() : [];
  const out: Item[] = [];
  for (const it of created) {
    await logEvent(it.id, "system", "planned", { brief: it.brief });
    out.push(await processItem(it, brand));
  }
  return { week, created: out.length, skipped: false, items: out, problems };
}
