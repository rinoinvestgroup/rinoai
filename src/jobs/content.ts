import { generateWeek } from "@/lib/content/week";
import { notify } from "@/lib/integrations/notify";
import type { JobResult } from "./run";

/** Monday 07:00 Dubai: plan, write, check and render the week, then tell the approvers. */
export async function contentWeek(opts: { now?: Date } = {}): Promise<JobResult> {
  const r = await generateWeek({ now: opts.now });
  if (r.skipped) return { rows: 0, skipped: true, message: `Week of ${r.week} already planned (${r.items.length} items)` };
  const ready = r.items.filter((i) => i.status === "needs_review").length;
  const blocked = r.items.filter((i) => i.compliance?.flags.some((f) => f.blocking)).length;
  const writers = [...new Set(r.items.map((i) => i.writtenBy ?? "none"))].join(", ");
  const message = `Week of ${r.week}: ${r.created} items, ${ready} ready for approval, ${blocked} with blocking flags. Captions by: ${writers}.${r.problems.length ? ` ${r.problems.join(" ")}` : ""}`;
  const sent = await notify(`Week of ${r.week} ready for approval`, message, "/approvals");
  return { rows: r.created, message: `${message} (${sent})` };
}
