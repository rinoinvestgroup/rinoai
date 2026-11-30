import { Suspense } from "react";
import { requireRole } from "@/lib/auth";
import { SECTIONS, ROLE_LABELS } from "@/lib/roles";
import { Nav } from "@/components/Nav";

export const dynamic = "force-dynamic";

export default async function DashLayout({ children }: { children: React.ReactNode }) {
  const s = await requireRole();
  const items = SECTIONS.filter((x) => (x.roles as readonly string[]).includes(s.role)).map(({ href, label }) => ({ href, label }));
  return (
    <div className="tk-shell">
      <aside className="tk-side">
        <div className="tk-brand"><i />TICK</div>
        <Suspense><Nav items={items} /></Suspense>
        <div className="tk-side-foot">
          <div><div style={{ color: "var(--text)" }}>{s.name}</div>{ROLE_LABELS[s.role]}</div>
          <form action="/api/auth/logout" method="post"><button className="tk-btn ghost small" type="submit">Sign out</button></form>
        </div>
      </aside>
      <main className="tk-main">{children}</main>
    </div>
  );
}
