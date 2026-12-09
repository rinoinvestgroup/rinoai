/* eslint-disable @next/next/no-img-element -- library thumbnails come from storage and rino_be, not next/image */
import { and, desc, eq, isNotNull, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRole } from "@/lib/auth";
import { storageBackend } from "@/lib/storage";
import { listMedia, fmtBytes, fmtDuration, fmtAspect } from "@/lib/library";
import { checkMedia, defaultFormat, FORMAT_LABEL, PLATFORMS, PLATFORM_SHORT } from "@/lib/publish/rules";
import { PLATFORM_LABEL } from "@/lib/content/queries";
import { PageHead } from "@/components/PageHead";
import { Uploader } from "./Uploader";
import { deleteMediaAction } from "./actions";

const TABS = [["uploads", "Uploads"], ["listings", "Listing photos"], ["creatives", "Rendered creatives"]] as const;

export default async function LibraryPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireRole();
  const sp = await searchParams;
  const tab = TABS.some(([k]) => k === sp.tab) ? sp.tab! : "uploads";

  return (
    <>
      <PageHead title="Library" sub="Your photos and videos, real listing photos from rino_be, and branded images TICK made" />
      <nav className="tk-tabs" aria-label="Library sections">
        {TABS.map(([k, label]) => <a key={k} href={`/library?tab=${k}`} aria-current={tab === k ? "true" : undefined}>{label}</a>)}
      </nav>
      {tab === "uploads" && <Uploads />}
      {tab === "listings" && <ListingPhotos market={sp.market === "dubai" ? "dubai" : sp.market === "spain" ? "spain" : undefined} />}
      {tab === "creatives" && <Creatives />}
    </>
  );
}

async function Uploads() {
  const items = await listMedia();
  return (
    <>
      <section className="tk-section" style={{ marginTop: 0 }}><Uploader mode={storageBackend()} /></section>
      <section className="tk-section">
        <h2>{items.length} files <small>badges show if each platform accepts it as a {"post/reel"}; hover for details</small></h2>
        {!items.length && <div className="tk-panel">No uploads yet.</div>}
        <div className="tk-media-grid">
          {items.map((m) => {
            const info = { kind: m.kind, mime: m.mime, sizeBytes: m.sizeBytes, width: m.width, height: m.height, durationSec: m.durationSec ? Number(m.durationSec) : null };
            return (
              <article key={m.id} className="tk-media">
                {m.kind === "image" ? <img src={m.url} alt={m.filename} className="tk-media-thumb" loading="lazy" />
                  : m.kind === "video" ? <video src={m.url} className="tk-media-thumb" preload="metadata" muted playsInline controls />
                  : m.kind === "audio" ? <div className="tk-media-thumb" style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 8, padding: 8 }}><b style={{ color: "var(--muted)" }}>♪ Music</b><audio src={m.url} controls preload="none" style={{ width: "100%" }} /></div>
                  : <div className="tk-media-thumb" style={{ display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700, color: "var(--muted)" }}>PDF</div>}
                <div className="tk-media-body">
                  <div style={{ color: "var(--text)", fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={m.filename}>{m.filename}</div>
                  <div>{[m.kind, fmtBytes(m.sizeBytes), m.width && m.height ? `${m.width}×${m.height}` : "", fmtAspect(m.width, m.height), m.durationSec ? fmtDuration(Number(m.durationSec)) : ""].filter(Boolean).join(" · ")}</div>
                  {m.kind === "audio" ? <div className="tk-note" style={{ margin: 0 }}>For reels (Create → Reel → Music). Royalty-free only.</div> : <div className="tk-fit">
                    {PLATFORMS.map((p) => {
                      const f = defaultFormat(info, p);
                      const r = checkMedia(info, p, f);
                      const tip = `${PLATFORM_LABEL[p]} ${FORMAT_LABEL[f]}: ${r.notes.length ? r.notes.join("; ") : "fits"}`;
                      return <span key={p} className={r.level} title={tip} aria-label={tip}>{PLATFORM_SHORT[p]} {r.level === "ok" ? "✓" : r.level === "warn" ? "!" : "✗"}</span>;
                    })}
                  </div>}
                  <form action={deleteMediaAction}><input type="hidden" name="id" value={m.id} /><button className="tk-btn ghost small" style={{ marginTop: 4 }}>Delete</button></form>
                </div>
              </article>
            );
          })}
        </div>
        <p className="tk-note">✓ fits · ! will be adjusted (cropped, resized or converted) · ✗ can’t be used for that platform. Exact checks run again for the format you pick in Create.</p>
      </section>
    </>
  );
}

async function ListingPhotos({ market }: { market?: "dubai" | "spain" }) {
  const rows = await db.select().from(schema.listingsCache).where(and(
    sql`${schema.listingsCache.status} like 'approved%'`,
    market ? eq(schema.listingsCache.market, market) : sql`true`,
    market === "dubai" ? isNotNull(schema.listingsCache.permitNumber) : sql`true`,
  )).orderBy(desc(sql`raw->>'updatedAt'`)).limit(40);
  return (
    <section className="tk-section" style={{ marginTop: 0 }}>
      <nav className="tk-tabs" aria-label="Market">
        <a href="/library?tab=listings" aria-current={!market ? "true" : undefined}>All live listings</a>
        <a href="/library?tab=listings&market=spain" aria-current={market === "spain" ? "true" : undefined}>Spain</a>
        <a href="/library?tab=listings&market=dubai" aria-current={market === "dubai" ? "true" : undefined}>Dubai (with permit only)</a>
      </nav>
      <p className="tk-note" style={{ marginTop: 0 }}>Real photos from rino_be, synced every 6 hours. Read-only here; pick a listing in Create to use them. Dubai posts can only use listings that have a DLD permit number.</p>
      {rows.map((l) => (
        <div key={l.id} className="tk-panel" style={{ marginBottom: 12 }}>
          <h3 style={{ marginBottom: 8 }}>{l.title}
            <small>{[l.market === "dubai" ? "Dubai" : "Spain", l.area, l.permitNumber ? `Permit ${l.permitNumber}` : l.market === "dubai" ? "no permit" : "", `${l.photos.length} photos`].filter(Boolean).join(" · ")}</small>
          </h3>
          <div className="tk-media-grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(110px, 1fr))" }}>
            {l.photos.slice(0, 8).map((u) => <img key={u} src={u} alt="" loading="lazy" className="tk-media-thumb" style={{ borderRadius: 8 }} />)}
          </div>
        </div>
      ))}
      {!rows.length && <div className="tk-panel">No listings. Run “Listings from rino_be” in Settings.</div>}
    </section>
  );
}

async function Creatives() {
  const assets = await db.select({ a: schema.contentAssets, item: { brief: schema.contentItems.brief, code: schema.contentItems.trackingCode } })
    .from(schema.contentAssets).leftJoin(schema.contentItems, eq(schema.contentItems.id, schema.contentAssets.itemId))
    .orderBy(desc(schema.contentAssets.createdAt)).limit(60);
  return (
    <section className="tk-section" style={{ marginTop: 0 }}>
      {!assets.length && <div className="tk-panel">No branded images yet. They’re made by the weekly plan and by Create.</div>}
      <div className="tk-media-grid">
        {assets.map(({ a, item }) => (
          <article key={a.id} className="tk-media">
            <img src={a.url} alt="" className="tk-media-thumb" loading="lazy" />
            <div className="tk-media-body">
              <div style={{ color: "var(--text)", fontWeight: 600 }}>{item?.code ?? ""} · {a.role}</div>
              <div>{a.width}×{a.height} · {a.prompt}</div>
              <div style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={item?.brief ?? ""}>{item?.brief}</div>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
