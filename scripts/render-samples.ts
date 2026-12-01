// Renders every built-in template with SAMPLE data, in English and Arabic, and saves the PNGs through storage.ts.
// Usage: pnpm creative:samples
import "./_env";
import { sqlClient } from "../src/db";
import { getBrand } from "../src/lib/brand";
import { builtin, CreativeBlocked, type CreativeRequest } from "../src/lib/creative";
import { sampleListings, SAMPLE_COPY } from "../src/lib/creative/samples";
import { putFile, storageBackend } from "../src/lib/storage";

async function run() {
  const brand = await getBrand();
  const { dubai, spain, dubaiNoPermit } = await sampleListings();
  const jobs: [string, CreativeRequest][] = [
    ["hero-dubai-en", { template: "listing-hero", size: "portrait", lang: "en", listing: dubai, copy: SAMPLE_COPY.heroDubai.en, sample: true }],
    ["hero-dubai-ar", { template: "listing-hero", size: "portrait", lang: "ar", listing: dubai, copy: SAMPLE_COPY.heroDubai.ar, sample: true }],
    ["hero-spain-square-en", { template: "listing-hero", size: "square", lang: "en", listing: spain, copy: SAMPLE_COPY.heroSpain.en, sample: true }],
    ["hero-spain-square-ar", { template: "listing-hero", size: "square", lang: "ar", listing: spain, copy: SAMPLE_COPY.heroSpain.ar, sample: true }],
    ["hero-dubai-linkedin-en", { template: "listing-hero", size: "linkedin", lang: "en", listing: dubai, copy: SAMPLE_COPY.heroDubai.en, sample: true }],
    ["carousel-dubai-en", { template: "listing-carousel", size: "portrait", lang: "en", listing: dubai, copy: SAMPLE_COPY.heroDubai.en, sample: true }],
    ["carousel-spain-ar", { template: "listing-carousel", size: "portrait", lang: "ar", listing: spain, copy: SAMPLE_COPY.heroSpain.ar, sample: true }],
    ["insight-en", { template: "market-insight", size: "portrait", lang: "en", copy: SAMPLE_COPY.insight.en, sample: true }],
    ["insight-ar", { template: "market-insight", size: "portrait", lang: "ar", copy: SAMPLE_COPY.insight.ar, sample: true }],
    ["tip-en", { template: "tip-card", size: "square", lang: "en", copy: SAMPLE_COPY.tip.en, sample: true }],
    ["tip-ar", { template: "tip-card", size: "square", lang: "ar", copy: SAMPLE_COPY.tip.ar, sample: true }],
    ["story-dubai-en", { template: "story-frame", size: "story", lang: "en", listing: dubai, copy: SAMPLE_COPY.story.en, sample: true }],
    ["story-dubai-ar", { template: "story-frame", size: "story", lang: "ar", listing: dubai, copy: SAMPLE_COPY.story.ar, sample: true }],
    ["greeting-en", { template: "greeting", size: "square", lang: "en", copy: SAMPLE_COPY.greeting.en, sample: true }],
    ["greeting-ar", { template: "greeting", size: "square", lang: "ar", copy: SAMPLE_COPY.greeting.ar, sample: true }],
    ["blocked-no-permit", { template: "listing-hero", size: "portrait", lang: "en", listing: dubaiNoPermit, sample: true }],
  ];
  console.log(`Storage: ${storageBackend()}`);
  for (const [name, req] of jobs) {
    const t0 = Date.now();
    try {
      const slides = await builtin.render(req, brand);
      for (const sl of slides) {
        const f = await putFile(`samples/${name}${slides.length > 1 ? `-${sl.role}` : ""}.png`, sl.png, "image/png");
        console.log(`✔ ${name.padEnd(24)} ${sl.role.padEnd(8)} ${sl.width}x${sl.height} ${(sl.png.length / 1024).toFixed(0)} KB  ${f.pathname}`);
      }
    } catch (e) {
      if (e instanceof CreativeBlocked) console.log(`⛔ ${name.padEnd(24)} blocked (${e.code}): ${e.message}`);
      else { console.log(`✖ ${name}`); throw e; }
    }
    if (Date.now() - t0 > 15000) console.log(`   slow: ${Date.now() - t0} ms`);
  }
  await sqlClient.end();
}
run().catch((e) => { console.error(e); process.exit(1); });
