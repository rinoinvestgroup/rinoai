// Renders the listing templates with REAL listings from listings_cache (synced from rino_be), in English and Arabic.
// Every image carries "PREVIEW · NOT APPROVED FOR PUBLISHING". Usage: pnpm creative:listings [listingId ...]
import "./_env";
import { and, eq, isNotNull, sql } from "drizzle-orm";
import { db, schema, sqlClient } from "../src/db";
import { getBrand } from "../src/lib/brand";
import { builtin, CreativeBlocked, type CreativeRequest, type ListingFacts } from "../src/lib/creative";
import { postReadyFacts } from "../src/lib/content/knowledge";
import { putFile } from "../src/lib/storage";

type Row = typeof schema.listingsCache.$inferSelect;
const num = (v: string | null) => (v == null ? null : Number(v));

function toFacts(r: Row): ListingFacts {
  const raw = (r.raw ?? {}) as { priceStarting?: boolean };
  return {
    id: r.id, market: r.market as "dubai" | "spain", title: r.title, titleAr: r.titleAr, area: r.area, type: r.type,
    bedrooms: r.bedrooms, sizeText: r.sizeText, sizeSqft: num(r.sizeSqft), sizeSqm: num(r.sizeSqm),
    price: num(r.price), priceFrom: !!raw.priceStarting, currency: r.currency, handover: r.handover, paymentPlan: r.paymentPlan,
    photos: r.photos, permitNumber: r.permitNumber, permitQrUrl: r.permitQrUrl,
  };
}

async function pick(market: "spain" | "dubai", n: number) {
  const rows = await db.select().from(schema.listingsCache).where(and(
    eq(schema.listingsCache.market, market),
    sql`${schema.listingsCache.status} like 'approved%'`,
    isNotNull(schema.listingsCache.price),
    sql`jsonb_array_length(${schema.listingsCache.photos}) >= 4`,
    market === "dubai" ? isNotNull(schema.listingsCache.permitNumber) : sql`true`,
  )).orderBy(sql`(${schema.listingsCache.titleAr} is not null) desc`, sql`(${schema.listingsCache.bedrooms} ~ '^[0-9]') desc`, sql`(raw->>'updatedAt') desc`).limit(n);
  return rows;
}

async function run() {
  const brand = await getBrand();
  const ids = process.argv.slice(2);
  const rows = ids.length
    ? await db.select().from(schema.listingsCache).where(sql`${schema.listingsCache.id} in ${ids}`)
    : [...(await pick("spain", 2)), ...(await pick("dubai", 2))];
  const L = rows.map(toFacts);
  const [s1, s2, d1, d2] = [L.find((x) => x.market === "spain"), L.filter((x) => x.market === "spain")[1], L.find((x) => x.market === "dubai"), L.filter((x) => x.market === "dubai")[1]];

  console.log("Listings used:");
  for (const r of rows) console.log(`  ${r.id}  [${r.market}] ${r.title} | ${r.area} | beds ${r.bedrooms ?? "-"} | size "${r.sizeText ?? ""}" | ${r.currency ?? ""} ${r.price ?? "-"} | permit ${r.permitNumber ?? "-"} | ar title: ${r.titleAr ? "yes" : "no"} | ${r.photos.length} photos`);

  const jobs: [string, CreativeRequest][] = [];
  const add = (name: string, req: Omit<CreativeRequest, "preview">) => jobs.push([name, { ...req, preview: true }]);
  for (const [tag, l] of [["spain1", s1], ["spain2", s2], ["dubai1", d1], ["dubai2", d2]] as const) {
    if (!l) continue;
    add(`${tag}-hero-en`, { template: "listing-hero", size: "portrait", lang: "en", listing: l });
    add(`${tag}-hero-ar`, { template: "listing-hero", size: "portrait", lang: "ar", listing: l });
  }
  if (s1) { add("spain1-carousel-en", { template: "listing-carousel", size: "portrait", lang: "en", listing: s1 }); add("spain1-story-en", { template: "story-frame", size: "story", lang: "en", listing: s1 }); }
  if (s2) add("spain2-square-en", { template: "listing-hero", size: "square", lang: "en", listing: s2 });
  if (d1) { add("dubai1-carousel-ar", { template: "listing-carousel", size: "portrait", lang: "ar", listing: d1 }); add("dubai1-story-ar", { template: "story-frame", size: "story", lang: "ar", listing: d1 }); }
  if (d2) add("dubai2-linkedin-en", { template: "listing-hero", size: "linkedin", lang: "en", listing: d2 });

  // Spain Business Formation tip list: points ONLY from content/knowledge/spain-business-formation.md
  const facts = await postReadyFacts("spain-business-formation.md");
  const filled = facts.length >= 3;
  jobs.push(["spain-business-tips-en", {
    template: "tip-list", size: "portrait", lang: "en", sample: !filled, preview: filled,
    copy: {
      headline: "3 things to know before opening a company in Spain",
      points: filled ? facts.slice(0, 3) : ["[Point 1: add it under Post-ready facts in spain-business-formation.md]", "[Point 2: from the same file]", "[Point 3: from the same file]"],
    },
  }]);

  for (const [name, req] of jobs) {
    try {
      const slides = await builtin.render(req, brand);
      for (const s of slides) {
        const f = await putFile(`listings/${name}${slides.length > 1 ? `-${s.role}` : ""}.png`, s.png, "image/png");
        console.log(`✔ ${name.padEnd(24)} ${s.role.padEnd(8)} ${s.width}x${s.height} ${(s.png.length / 1024).toFixed(0)} KB  ${f.pathname}`);
      }
    } catch (e) {
      if (e instanceof CreativeBlocked) console.log(`⛔ ${name.padEnd(24)} blocked (${e.code}): ${e.message}`);
      else throw e;
    }
  }
  if (!filled) console.log(`ℹ Spain Business tip list uses placeholders: spain-business-formation.md has ${facts.length} post-ready facts (needs 3).`);
  await sqlClient.end();
}
run().catch((e) => { console.error(e); process.exit(1); });
