import { asc } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRole } from "@/lib/auth";
import { ROLES, ROLE_LABELS, normalizeRole } from "@/lib/roles";
import { PageHead } from "@/components/PageHead";
import { createUserAction, updateUserAction } from "../actions";

export default async function UsersPage() {
  const me = await requireRole("admin");
  const users = await db.select().from(schema.users).orderBy(asc(schema.users.name));
  return (
    <>
      <PageHead title="Users" sub="Admin: everything · Approver: approves and edits · Editor: creates and edits, can't approve" />
      <p className="tk-note" style={{ marginTop: -8 }}><a className="tk-link" href="/settings">← Settings</a></p>
      <section className="tk-section">
        <div className="tk-panel tk-table-wrap">
          <table className="tk-table">
            <thead><tr><th>Person</th><th>Role · new password · active</th></tr></thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td>{u.name}<div className="tk-note" style={{ margin: 0 }}>{u.email}{u.id === me.uid ? " · you" : ""}</div></td>
                  <td>
                    <form action={updateUserAction} className="tk-inline-form">
                      <input type="hidden" name="id" value={u.id} />
                      <RoleSelect v={normalizeRole(u.role)} />
                      <input className="tk-input" name="password" type="password" placeholder="New password (optional)" minLength={8} autoComplete="new-password" />
                      <label className="tk-check"><input type="checkbox" name="active" defaultChecked={u.active} /> Active</label>
                      <button className="tk-btn ghost small">Save</button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <h3 style={{ marginTop: 20 }}>Add a person</h3>
          <form action={createUserAction} className="tk-form-row">
            <label className="tk-field">Name<input className="tk-input" name="name" required /></label>
            <label className="tk-field">Email<input className="tk-input" name="email" type="email" required /></label>
            <label className="tk-field">Password (8+ characters)<input className="tk-input" name="password" type="password" minLength={8} required autoComplete="new-password" /></label>
            <label className="tk-field">Role<RoleSelect v="editor" /></label>
            <div><button className="tk-btn" type="submit">Add</button></div>
          </form>
        </div>
      </section>
    </>
  );
}

function RoleSelect({ v }: { v: string }) {
  return <select className="tk-select" name="role" defaultValue={v}>{ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}</select>;
}
