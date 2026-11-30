import { NextResponse } from "next/server";
import { JOBS, type JobName } from "@/jobs";
import { hasValidKey } from "@/lib/secret";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Called by Vercel Cron (see vercel.json), e.g. GET /api/cron/bitrix */
export async function GET(req: Request, ctx: { params: Promise<{ job: string }> }) {
  if (!hasValidKey(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { job } = await ctx.params;
  if (!(job in JOBS)) return NextResponse.json({ error: `Unknown job ${job}` }, { status: 404 });
  const result = await JOBS[job as JobName].run();
  return NextResponse.json({ job, ...result }, { status: result.ok ? 200 : 500 });
}
