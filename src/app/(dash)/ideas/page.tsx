import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRole } from "@/lib/auth";
import { modelChain } from "@/lib/ai";
import { PLATFORM_LABEL } from "@/lib/content/queries";
import { PageHead } from "@/components/PageHead";
import { suggestIdeasAction } from "../actions";
import { createDraftFromIdeaAction, dismissIdeaAction } from "./actions";
import { SubmitButton } from "@/components/SubmitButton";

const KIND: Record<string, string> = { "spain-business": "Spain Business", "spain-property": "Spain listing", "dubai-property": "Dubai listing", insight: "Market insight", company: "Company", date: "Key date" };

export default async function IdeasPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireRole();
  const sp = await searchParams;
  const ideas = await db.select().from(schema.ideas).where(eq(schema.ideas.status, "new")).orderBy(desc(schema.ideas.createdAt)).limit(60);
  const ai = modelChain("ideas").length > 0;
  return (
    <>
      <PageHead title="Ideas" sub={ai ? "From rules (new listings, gaps, dates) and AI. Dismissed ideas don't come back." : "From rules: new listings, pillars not covered, key dates, calendar gaps. AI ideas start when an AI key is set (Settings → AI)."} />
      <form action={suggestIdeasAction} className="tk-panel tk-inline-form">
        <input className="tk-input" name="topic" placeholder={ai ? "Optional topic, e.g. Spain company setup" : "Topic needs AI (Settings → AI)"} disabled={!ai} />
        <button className="tk-btn">Suggest 10 ideas</button>
      </form>
      {sp.error && <div className="tk-panel tk-flash bad">{sp.error}</div>}
      {sp.added != null && <div className="tk-panel tk-flash">{Number(sp.added) ? `${sp.added} new ideas${Number(sp.ai) ? ` (${sp.ai} from AI)` : ""}.` : "No new ideas: everything the rules found is already on the list, posted or dismissed."}</div>}
      <section className="tk-section">
        {!ideas.length && <div className="tk-panel">No ideas yet. Press <b>Suggest 10 ideas</b>.</div>}
        <div className="tk-ideas">
          {ideas.map((i) => (
            <article key={i.id} className="tk-panel tk-idea">
              <div className="tk-item-meta"><span className="tk-chip">{KIND[i.kind] ?? i.kind}</span><span className="dim">{i.format} · {i.platforms.map((p) => PLATFORM_LABEL[p] ?? p).join(", ")}</span></div>
              <h3 style={{ margin: "8px 0 4px", color: "var(--text)", fontSize: 15 }}>{i.title}</h3>
              <p className="tk-note" style={{ margin: 0 }}>{i.brief}</p>
              <p style={{ margin: "6px 0 10px", fontSize: 12 }}><b>Why:</b> {i.why} <span className="dim">· {i.source === "rules" ? "rule" : i.source}</span></p>
              <div className="tk-actions">
                <form action={createDraftFromIdeaAction}><input type="hidden" name="id" value={i.id} /><SubmitButton className="tk-btn small" pending="Making…">{i.format === "reel" ? "Open in Create" : "Create draft"}</SubmitButton></form>
                <Link className="tk-btn ghost small" href={`/create?idea=${i.id}`}>Edit first</Link>
                <form action={dismissIdeaAction}><input type="hidden" name="id" value={i.id} /><button className="tk-btn ghost small">Dismiss</button></form>
              </div>
            </article>
          ))}
        </div>
      </section>
    </>
  );
}
