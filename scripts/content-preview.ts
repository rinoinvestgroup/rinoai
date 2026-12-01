// Shows next week's plan and renders its images WITHOUT saving anything. Usage: pnpm content:preview [outDir]
import "./_env";
import { writeFileSync, mkdirSync } from "node:fs";
import { eq } from "drizzle-orm";
import { sqlClient, db, schema } from "../src/db";
import { getBrand } from "../src/lib/brand";
import { buildWeekPlan, weekToPlan, ymd } from "../src/lib/content/plan";
import { creativeRequest } from "../src/lib/content/render";
import { builtin } from "../src/lib/creative";

async function run() {
  const out = process.argv[2] ?? "public/creatives/preview";
  mkdirSync(out, { recursive: true });
  const brand = await getBrand();
  const ws = weekToPlan();
  const { items, problems } = await buildWeekPlan(brand, ws);
  console.log(`Week of ${ymd(ws)}: ${items.length} items${problems.length ? ` · ${problems.join(" ")}` : ""}`);
  for (const it of items) {
    const listing = it.listingId ? (await db.query.listingsCache.findFirst({ where: eq(schema.listingsCache.id, it.listingId) })) ?? null : null;
    const asItem = { ...it, id: 0, captions: {}, hashtags: {}, compliance: null } as unknown as typeof schema.contentItems.$inferSelect;
    const slides = await builtin.render({ ...creativeRequest(asItem, listing, brand), preview: true }, brand);
    slides.forEach((s, i) => writeFileSync(`${out}/${it.trackingCode}-${i + 1}.png`, s.png));
    const when = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dubai", weekday: "short", hour: "2-digit", minute: "2-digit" }).format(it.scheduledAt!);
    console.log(`${it.trackingCode}  ${when.padEnd(10)} ${(it.format ?? "").padEnd(5)} ${it.platforms!.join("+").padEnd(18)} ${(it.onImage?.template ?? "").padEnd(16)} ${it.brief}  (${slides.length} img)`);
  }
  await sqlClient.end();
}
run().catch((e) => { console.error(e); process.exit(1); });
