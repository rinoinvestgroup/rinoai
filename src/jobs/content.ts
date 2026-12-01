import { generateWeek } from "@/lib/content/week";
import type { JobResult } from "./run";

/** Monday 07:00 Dubai: plan, write, check and render the week, then tell the approvers. */
export async function contentWeek(): Promise<JobResult> {
  const r = await generateWeek();
  if (r.skipped) return { rows: 0, skipped: true, message: `Week of ${r.week} already planned (${r.items.length} items)` };
  const ready = r.items.filter((i) => i.status === "needs_review").length;
  const blocked = r.items.filter((i) => i.compliance?.flags.some((f) => f.blocking)).length;
  return { rows: r.created, message: `Week of ${r.week}: ${r.created} items, ${ready} ready for review, ${blocked} with blocking flags${r.problems.length ? `. ${r.problems.join(" ")}` : ""}` };
}
