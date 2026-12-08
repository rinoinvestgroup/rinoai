import "./_env";
import { sqlClient } from "../src/db";
import { JOBS, type JobName } from "../src/jobs";

// Usage: pnpm exec tsx scripts/run-job.ts <listings|content-week|all>
async function run() {
  const arg = process.argv[2] ?? "all";
  const names = arg === "all" ? (Object.keys(JOBS) as JobName[]) : [arg as JobName];
  for (const n of names) {
    if (!(n in JOBS)) { console.log(`Unknown job "${n}". Use: ${Object.keys(JOBS).join(", ")}, all`); break; }
    const r = await JOBS[n].run();
    console.log(`${r.ok ? "OK" : "FAILED"} ${n}: ${r.message ?? ""} (${r.rows} rows)`);
  }
  await sqlClient.end();
}
run().catch((e) => { console.error(e); process.exit(1); });
