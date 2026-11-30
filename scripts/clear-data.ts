import "./_env";
import { sqlClient } from "../src/db";

async function run() {
// Deletes all leads, deals, calls, spend, social, DMs, alerts and sync history. Keeps users, agents and settings.
await sqlClient`truncate leads, deals, calls, ad_spend_daily, social_daily, dm_messages, alerts, sync_runs`;
console.log("✔ Data cleared (users, agents and settings kept)");
await sqlClient.end();
}
run().catch((e) => { console.error(e); process.exit(1); });
