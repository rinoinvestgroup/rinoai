import { Suspense } from "react";
import { sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRole } from "@/lib/auth";
import { navFor, ROLE_LABELS } from "@/lib/roles";
import { Nav } from "@/components/Nav";

export const dynamic = "force-dynamic";

export default async function DashLayout({ children }: { children: React.ReactNode }) {
  const s = await requireRole();
  const items = navFor(s.role);
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.contentItems).where(sql`${schema.contentItems.status} = 'needs_review'`);
  return (
    <div className="tk-shell">
      <aside className="tk-side">
        <div className="tk-brand">
          {/* eslint-disable-next-line @next/next/no-img-element -- small static logo, already resized */}
          <img src="/rino-logo.png" alt="Rino Invest Group" width={960} height={152} />
          <span className="name"><i />TICK · Social</span>
        </div>
        <Suspense><Nav items={items} badges={{ "/approvals": n }} /></Suspense>
        <div className="tk-side-foot">
          <div><div style={{ color: "var(--text)" }}>{s.name}</div>{ROLE_LABELS[s.role]}</div>
          <form action="/api/auth/logout" method="post"><button className="tk-btn ghost small" type="submit">Sign out</button></form>
        </div>
      </aside>
      <main className="tk-main">{children}</main>
    </div>
  );
}
