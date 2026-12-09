import { requireRole } from "@/lib/auth";
import { TZ } from "@/lib/env";
import { publisher, getPublishing, PLATFORMS, SUPPORT, FORMAT_LABEL, type ConnectedAccount } from "@/lib/publish";
import { profileName } from "@/lib/publish/upload-post";
import { PLATFORM_LABEL } from "@/lib/content/queries";
import { PageHead } from "@/components/PageHead";
import { testConnectionAction, createProfileAction, connectAction, disconnectAction, savePagesAction } from "./actions";

export default async function AccountsPage() {
  await requireRole("admin");
  const p = publisher();
  const pub = await getPublishing();
  const tz = TZ();

  let accounts: ConnectedAccount[] = [];
  let profileExists = false;
  let error: string | null = null;
  let fbPages: { id: string; name: string }[] = [];
  let liPages: { id: string; name: string }[] = [];
  if (p.configured()) {
    try {
      const a = await p.accounts();
      accounts = a.accounts;
      profileExists = a.profileExists;
      const has = (pl: string) => a.accounts.some((x) => x.platform === pl && x.connected);
      if (has("facebook")) fbPages = await p.facebookPages().catch(() => []);
      if (has("linkedin")) liPages = await p.linkedinPages().catch(() => []);
    } catch (e) {
      error = (e as Error).message;
    }
  }

  return (
    <>
      <PageHead title="Accounts" sub={`Social accounts TICK publishes to, through ${p.name}. Tokens are kept by ${p.name}, never shown here.`} />
      <p className="tk-note" style={{ marginTop: -8 }}><a className="tk-link" href="/settings">← Settings</a></p>

      <section className="tk-section">
        <div className="tk-panel">
          <h3>Ready to publish? <small>checklist · full guide in docs/SETUP-PUBLISHING.md</small></h3>
          <ul className="tk-checklist">
            <Check ok={p.configured()} label="UPLOAD_POST_API_KEY set in .env.local" hint="You add this yourself (never paste it in chat), then restart TICK." />
            <Check ok={!!pub.lastTest?.ok} label="Key tested" hint="Press Test connection below." />
            <Check ok={profileExists} label={`Profile “${profileName()}” created`} hint="Press Create profile below." />
            {PLATFORMS.map((pl) => {
              const a = accounts.find((x) => x.platform === pl);
              const page = pl === "facebook" ? pub.facebookPageName : pl === "linkedin" ? pub.linkedinPageName : null;
              const needsPage = pl === "facebook" || pl === "linkedin";
              const ok = !!a?.connected && !a.needsReconnect && (!needsPage || !!page);
              const state = !a?.connected ? "not connected" : a.needsReconnect ? "reconnect needed" : needsPage && !page ? `connected as ${a.name ?? "?"} · choose the ${pl === "linkedin" ? "company " : ""}page below` : `${a.name ?? "connected"}${page ? ` → ${page}` : ""}`;
              return <Check key={pl} ok={ok} label={`${PLATFORM_LABEL[pl]}: ${state}`} hint={`Mode: ${pub.live[pl] ? "Live" : "Dry run"}`} />;
            })}
          </ul>
          <p className="tk-note">Dry run = TICK does everything except the final send, and shows what it would post. A platform goes Live only when you switch it (Step 7). Nothing is ever posted without approval.</p>
        </div>
      </section>

      {!p.configured() && (
        <div className="tk-panel tk-section" style={{ borderLeft: "3px solid var(--warn)" }}>
          <h3>Set up {p.name} (one time)</h3>
          <ol style={{ margin: 0, paddingLeft: 18, lineHeight: 1.8 }}>
            <li>Open <b>upload-post.com</b> and sign up. Free allows 10 uploads a month and no TikTok; <b>Basic</b> ($24/month, or $16/month billed yearly) is needed for all 5 accounts.</li>
            <li>Open <b>app.upload-post.com/api-keys</b> → <b>Generate New API Key</b> → copy it.</li>
            <li>Paste it in <code>.env.local</code> as <code>UPLOAD_POST_API_KEY=…</code> (don’t paste it in chat), then restart <code>pnpm dev</code>.</li>
            <li>Come back here and press <b>Test connection</b>, then <b>Connect</b> for each platform.</li>
          </ol>
        </div>
      )}

      <section className="tk-section tk-grid tk-2">
        <div className="tk-panel">
          <h3>Connection <small>profile “{profileName()}”</small></h3>
          <p style={{ margin: "0 0 10px" }}>
            {pub.lastTest
              ? <><span className="tk-chip" style={{ ["--c" as string]: pub.lastTest.ok ? "var(--good)" : "var(--bad)" }}>{pub.lastTest.ok ? "OK" : "Failed"}</span> {pub.lastTest.message}
                  <span className="tk-note"> · tested {new Date(pub.lastTest.at).toLocaleString("en-GB", { timeZone: tz, dateStyle: "short", timeStyle: "short" })}</span></>
              : <span className="dim">Not tested yet.</span>}
          </p>
          {error && <p className="tk-note" style={{ color: "var(--bad)" }}>Couldn’t read accounts: {error}</p>}
          <div className="tk-inline-form">
            <form action={testConnectionAction}><button className="tk-btn ghost small" disabled={!p.configured()}>Test connection</button></form>
            {p.configured() && !profileExists && !error && <form action={createProfileAction}><button className="tk-btn small">Create profile “{profileName()}”</button></form>}
            {p.configured() && <form action={connectAction}><button className="tk-btn small">Connect accounts…</button></form>}
          </div>
          <p className="tk-note">“Connect” opens {p.name}’s sign-in page (link valid 48 h, single use). After signing in you come back here.</p>
        </div>

        <div className="tk-panel">
          <h3>What each platform can publish <small>through {p.name}</small></h3>
          <div className="tk-table-wrap"><table className="tk-table"><tbody>
            {PLATFORMS.map((pl) => (
              <tr key={pl}><td>{PLATFORM_LABEL[pl]}</td><td className="dim">{SUPPORT[pl].map((f) => FORMAT_LABEL[f]).join(" · ")}{pl === "linkedin" ? " · PDF document" : ""}</td></tr>
            ))}
          </tbody></table></div>
        </div>
      </section>

      <section className="tk-section">
        <h2>Platforms</h2>
        <div className="tk-panel tk-table-wrap">
          <table className="tk-table">
            <thead><tr><th>Platform</th><th>Status</th><th>Account</th><th>Live posting</th><th /></tr></thead>
            <tbody>
              {PLATFORMS.map((pl) => {
                const a = accounts.find((x) => x.platform === pl);
                const status = !p.configured() ? ["Not set up", "var(--faint)"] : a?.needsReconnect ? ["Reconnect needed", "var(--bad)"] : a?.connected ? ["Connected", "var(--good)"] : ["Not connected", "var(--faint)"];
                return (
                  <tr key={pl}>
                    <td>{PLATFORM_LABEL[pl]}</td>
                    <td><span className="tk-chip" style={{ ["--c" as string]: status[1] }}>{status[0]}</span></td>
                    <td className="dim">{a?.name ?? "—"}</td>
                    <td className="dim">{pub.live[pl] ? "Live" : "Dry run"}</td>
                    <td className="r">
                      <div className="tk-inline-form" style={{ justifyContent: "flex-end" }}>
                        <form action={connectAction}><input type="hidden" name="platform" value={pl} /><button className="tk-btn ghost small" disabled={!p.configured()}>{a?.connected ? "Reconnect" : "Connect"}</button></form>
                        {a?.connected && <form action={disconnectAction}><input type="hidden" name="platform" value={pl} /><button className="tk-btn ghost small">Disconnect</button></form>}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="tk-note">Token expiry dates aren’t provided by {p.name}; when a token expires the status turns to “Reconnect needed” and publishing to that platform pauses. Every platform stays in dry run until you switch it to Live (Step 7).</p>
        </div>
      </section>

      {(fbPages.length > 0 || liPages.length > 0) && (
        <section className="tk-section">
          <h2>Which page to post to</h2>
          <form action={savePagesAction} className="tk-panel tk-form-row">
            {fbPages.length > 0 && (
              <label className="tk-field">Facebook page
                <select className="tk-select" name="facebook" defaultValue={pub.facebookPageId ? `${pub.facebookPageId}|${pub.facebookPageName ?? ""}` : ""}>
                  <option value="">Choose…</option>
                  {fbPages.map((x) => <option key={x.id} value={`${x.id}|${x.name}`}>{x.name}</option>)}
                </select>
              </label>
            )}
            {liPages.length > 0 && (
              <label className="tk-field">LinkedIn company page
                <select className="tk-select" name="linkedin" defaultValue={pub.linkedinPageId ? `${pub.linkedinPageId}|${pub.linkedinPageName ?? ""}` : ""}>
                  <option value="">Choose…</option>
                  {liPages.map((x) => <option key={x.id} value={`${x.id}|${x.name}`}>{x.name}</option>)}
                </select>
              </label>
            )}
            <div><button className="tk-btn" type="submit">Save pages</button></div>
          </form>
        </section>
      )}
    </>
  );
}

function Check({ ok, label, hint }: { ok: boolean; label: string; hint?: string }) {
  return (
    <li className={ok ? "ok" : "todo"}>
      <span aria-hidden>{ok ? "✓" : "○"}</span>
      <span>{label}{hint && <small className="tk-note"> · {hint}</small>}</span>
    </li>
  );
}
