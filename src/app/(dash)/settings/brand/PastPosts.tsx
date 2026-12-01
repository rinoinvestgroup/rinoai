import { desc } from "drizzle-orm";
import { db, schema } from "@/db";
import { addExampleAction, pasteExamplesAction, deleteExampleAction } from "./examples-actions";

const P_LABEL: Record<string, string> = { instagram: "Instagram", facebook: "Facebook", linkedin: "LinkedIn" };

/** Past posts the team picks as style examples for Claude (8.3). Aim for 10–20. */
export async function PastPosts() {
  const rows = await db.select().from(schema.contentExamples).orderBy(desc(schema.contentExamples.createdAt));
  const n = rows.length;
  return (
    <section className="tk-section">
      <h2>Past posts <small>{n} saved · aim for 10–20 of your best · Claude copies their style, never their facts</small></h2>

      <div className="tk-grid tk-2">
        <form action={addExampleAction} className="tk-panel" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <h3>Add one post</h3>
          <div className="tk-form-row">
            <label className="tk-field">Platform
              <select className="tk-select" name="platform" defaultValue="instagram">
                {Object.entries(P_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </label>
            <label className="tk-field">Posted on<input className="tk-input" type="date" name="postedOn" /></label>
          </div>
          <label className="tk-field">Caption (paste it exactly)<textarea className="tk-input" name="caption" rows={6} required style={{ resize: "vertical", fontFamily: "inherit", lineHeight: 1.5 }} /></label>
          <div className="tk-form-row">
            <label className="tk-field">Image (upload, max 4 MB)<input className="tk-input" type="file" name="image" accept="image/*" /></label>
            <label className="tk-field">…or image link<input className="tk-input" name="imageUrl" placeholder="https://…" /></label>
          </div>
          <label className="tk-field">Link to the post (optional)<input className="tk-input" name="postUrl" placeholder="https://www.instagram.com/p/…" /></label>
          <label className="tk-field">Why it worked (optional)<input className="tk-input" name="notes" placeholder="e.g. lots of saves; simple 3-point carousel" /></label>
          <div><button className="tk-btn" type="submit">Add post</button></div>
        </form>

        <form action={pasteExamplesAction} className="tk-panel" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <h3>Paste several captions</h3>
          <label className="tk-field">Platform
            <select className="tk-select" name="platform" defaultValue="instagram">
              {Object.entries(P_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
          <label className="tk-field">Captions, separated by a line with ---
            <textarea className="tk-input" name="captions" rows={12} placeholder={"First caption…\n---\nSecond caption…"} style={{ resize: "vertical", fontFamily: "inherit", lineHeight: 1.5 }} />
          </label>
          <div><button className="tk-btn ghost" type="submit">Add all</button></div>
        </form>
      </div>

      {n > 0 && (
        <div className="tk-panel tk-table-wrap" style={{ marginTop: 16 }}>
          <table className="tk-table">
            <thead><tr><th>Image</th><th>Platform</th><th>Caption</th><th>Notes</th><th /></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td style={{ width: 72 }}>
                    {/* eslint-disable-next-line @next/next/no-img-element -- user-supplied example thumbnails */}
                    {r.imageUrl ? <img src={r.imageUrl} alt="" width={56} height={56} style={{ objectFit: "cover", borderRadius: 8, display: "block" }} /> : <span className="dim">—</span>}
                  </td>
                  <td className="dim">{P_LABEL[r.platform] ?? r.platform}{r.postedOn ? <div className="tk-note" style={{ margin: 0 }}>{r.postedOn}</div> : null}</td>
                  <td style={{ maxWidth: 520, whiteSpace: "pre-wrap" }}>{r.caption.length > 280 ? `${r.caption.slice(0, 280)}…` : r.caption}{r.postUrl && <div><a className="tk-link" href={r.postUrl} target="_blank" rel="noreferrer">Open post</a></div>}</td>
                  <td className="dim" style={{ maxWidth: 220 }}>{r.notes ?? ""}</td>
                  <td className="r"><form action={deleteExampleAction}><input type="hidden" name="id" value={r.id} /><button className="tk-btn ghost small">Remove</button></form></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
