import { requireRole } from "@/lib/auth";
import { db, schema } from "@/db";
import { sql } from "drizzle-orm";
import { canApprove } from "@/lib/roles";
import { PageHead } from "@/components/PageHead";

// Placeholder until step 8.6 builds the calendar, queue and approval screens.
export default async function ContentPage() {
  const me = await requireRole("head", "marketing", "content");
  const [counts, listings] = await Promise.all([
    db.select({ status: schema.contentItems.status, n: sql<number>`count(*)::int` }).from(schema.contentItems).groupBy(schema.contentItems.status),
    db.select({ market: schema.listingsCache.market, n: sql<number>`count(*)::int` }).from(schema.listingsCache).groupBy(schema.listingsCache.market),
  ]);
  return (
    <>
      <PageHead title="Content Studio" sub="Plan, write, design and approve Rino's social posts." period={false} />
      <div className="tk-panel">
        <h3>Being built <small>Phase 8</small></h3>
        <p>The weekly calendar, review queue and approval screens come in step 8.6.</p>
        <p className="tk-note">
          Content items: {counts.length ? counts.map((c) => `${c.n} ${c.status}`).join(", ") : "none yet"} ·
          Listings: {listings.length ? listings.map((l) => `${l.n} ${l.market}`).join(", ") : "none yet"} ·
          You {canApprove(me.role) ? "can" : "can’t"} approve posts.
        </p>
        {canApprove(me.role) && <p><a className="tk-link" href="/settings/brand">Edit the brand profile →</a></p>}
      </div>
    </>
  );
}
