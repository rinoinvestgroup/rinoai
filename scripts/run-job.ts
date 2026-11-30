import "./_env";
import { sqlClient } from "../src/db";
import { JOBS, type JobName } from "../src/jobs";

async function run() {
// Usage: pnpm sync:bitrix   or   tsx scripts/run-job.ts <bitrix|bitrix-full|ads|social|alerts|all>
const arg = process.argv[2] ?? "all";
const names = arg === "all" ? (["bitrix", "ads", "social", "alerts"] as JobName[]) : [arg as JobName];
for (const n of names) {
  if (!(n in JOBS)) { console.log(`Unknown job "${n}". Use: ${Object.keys(JOBS).join(", ")}, all`); break; }
  const r = await JOBS[n].run();
  console.log(`${r.ok ? "✔" : "✖"} ${n}: ${r.message ?? ""} (${r.rows} rows)`);
}
await sqlClient.end();
}
run().catch((e) => { console.error(e); process.exit(1); });
