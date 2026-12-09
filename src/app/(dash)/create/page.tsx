import { and, desc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRole } from "@/lib/auth";
import { getBrand } from "@/lib/brand";
import { TZ } from "@/lib/env";
import { aiLabel } from "@/lib/ai";
import { canApprove } from "@/lib/roles";
import { storageBackend } from "@/lib/storage";
import { listMedia } from "@/lib/library";
import { bestTimesFor } from "@/lib/content/compose";
import { postReadyByFile } from "@/lib/content/knowledge";
import { viewOf } from "@/lib/content/composer-view";
import { savedCanvaTemplates } from "@/lib/creative/canva-templates";
import { canvaConfigured } from "@/lib/integrations/canva";
import { PLATFORMS, SUPPORT } from "@/lib/publish/rules";
import { PageHead } from "@/components/PageHead";
import { Composer, type ComposerData, type ComposerStart } from "./Composer";

export const dynamic = "force-dynamic";

export default async function CreatePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const me = await requireRole();
  const sp = await searchParams;
  const brand = await getBrand();
  const L = schema.listingsCache;

  const listings = await db.select({
    id: L.id, title: L.title, area: L.area, market: L.market, price: L.price, currency: L.currency, permit: L.permitNumber,
    photo: sql<string | null>`${L.photos}->>0`, photoCount: sql<number>`jsonb_array_length(${L.photos})::int`,
  }).from(L).where(and(
    sql`${L.status} like 'approved%'`, sql`jsonb_array_length(${L.photos}) >= 1`,
    sql`(${L.market} = 'spain' or ${L.permitNumber} is not null)`, // rule 3: Dubai only with a DLD permit
  )).orderBy(desc(sql`raw->>'createdAt'`));

  const media = (await listMedia(120)).map((m) => ({ id: m.id, kind: m.kind, url: m.url, filename: m.filename, width: m.width, height: m.height, durationSec: m.durationSec ? Number(m.durationSec) : null }));
  const facts = (await postReadyByFile()).filter((f) => f.facts.length);

  const data: ComposerData = {
    tz: TZ(),
    listings: listings.map((l) => ({ ...l, price: l.price ? Number(l.price) : null })),
    media, facts, platforms: [...PLATFORMS], support: SUPPORT,
    bestTimes: Object.fromEntries(PLATFORMS.map((p) => [p, bestTimesFor(brand, p)])),
    arabic: (brand.languages.instagram ?? []).includes("ar"),
    ai: aiLabel(),
    storage: storageBackend(),
    canApprove: canApprove(me.role),
    canva: canvaConfigured() ? ((await savedCanvaTemplates())?.templates ?? []).filter((t) => !t.unknown.length).map((t) => ({ id: t.id, title: t.title, listing: t.listing })) : [],
  };

  // Open an existing item (?id=), or start from an idea (?idea=).
  let start: ComposerStart = null;
  if (sp.id) {
    const row = await db.query.contentItems.findFirst({ where: eq(schema.contentItems.id, Number(sp.id)) });
    if (row) start = { kind: "item", item: await viewOf(row), brief: row.brief ?? "", listingId: row.listingId, onImage: row.onImage ?? {} };
  } else if (sp.idea) {
    const idea = await db.query.ideas.findFirst({ where: eq(schema.ideas.id, Number(sp.idea)) });
    if (idea) start = { kind: "idea", idea: { id: idea.id, title: idea.title, brief: idea.brief, kind: idea.kind, format: idea.format, platforms: idea.platforms, listingId: idea.listingId } };
  }

  return (
    <>
      <PageHead title={start?.kind === "item" ? `Edit · ${start.item.trackingCode ?? start.item.id}` : "Create"} sub="Any post, carousel, story or reel: pick the format, platforms and media, then let TICK write the captions." />
      <Composer data={data} start={start} />
    </>
  );
}
