import { requireRole } from "@/lib/auth";
import { getBrand, PLATFORMS, FORMATS, QR_POSITIONS } from "@/lib/brand";
import { PageHead } from "@/components/PageHead";
import { saveBrandAction } from "./actions";
import { PastPosts } from "./PastPosts";

const P_LABEL = { instagram: "Instagram", facebook: "Facebook", linkedin: "LinkedIn" } as const;

export default async function BrandPage() {
  const me = await requireRole("head", "marketing");
  const b = await getBrand();
  const total = b.pillars.reduce((s, p) => s + p.target, 0);

  return (
    <>
      <PageHead title="Brand profile" sub="How Claude writes Rino's posts. Content Studio reads this every time it plans or writes." period={false} />
      {me.role === "head" && <p className="tk-note" style={{ marginTop: -8 }}><a className="tk-link" href="/settings">← Back to Settings</a></p>}

      {!b.permit.confirmedByCompliance && (
        <div className="tk-panel" style={{ borderLeft: "3px solid var(--warn)", marginBottom: 16 }}>
          <strong>Before go-live:</strong> ask our compliance person to confirm the Dubai permit rules below, and the Spain team to check the
          regulatory notes. Then tick “Confirmed by compliance”.
        </div>
      )}

      <form action={saveBrandAction} style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        <section className="tk-panel">
          <h3>Voice and words</h3>
          <div className="tk-form-row" style={{ alignItems: "start" }}>
            <Area label="Voice and tone" name="voice" v={b.voice} rows={4} />
            <Area label="Words to use (one per line)" name="wordsToUse" v={b.wordsToUse.join("\n")} rows={4} />
            <Area label="Words to avoid (one per line)" name="wordsToAvoid" v={b.wordsToAvoid.join("\n")} rows={4} />
          </div>
        </section>

        <section className="tk-panel">
          <h3>Priorities and pillars <small>pillars: name | target %. Now {total}%{total !== 100 ? " (should add up to 100)" : ""}</small></h3>
          <div className="tk-form-row" style={{ alignItems: "start" }}>
            <Area label="Business priority order (highest first, one per line)" name="priorities" v={b.priorities.join("\n")} rows={6} />
            <Area label="Content pillars (one per line)" name="pillars" v={b.pillars.map((p) => `${p.name} | ${p.target}`).join("\n")} rows={6} />
          </div>
        </section>

        <section className="tk-panel">
          <h3>Per platform <small>posts per week per format, languages, best times (Dubai time), hashtags</small></h3>
          <div className="tk-table-wrap">
            <table className="tk-table">
              <thead><tr><th>Platform</th>{FORMATS.map((f) => <th key={f} className="r">{f === "story" ? "stories" : `${f}s`} / wk</th>)}<th>Languages</th><th>Best times</th><th>Standard hashtags</th></tr></thead>
              <tbody>
                {PLATFORMS.map((p) => (
                  <tr key={p}>
                    <td>{P_LABEL[p]}</td>
                    {FORMATS.map((f) => (
                      <td key={f} className="r"><input className="tk-input" style={{ width: 64 }} type="number" min={0} name={`freq_${p}_${f}`} defaultValue={b.frequency[p][f]} aria-label={`${P_LABEL[p]} ${f}s per week`} /></td>
                    ))}
                    <td><input className="tk-input" style={{ minWidth: 90 }} name={`lang_${p}`} defaultValue={b.languages[p].join(", ")} placeholder="en, ar" aria-label={`${P_LABEL[p]} languages`} /></td>
                    <td><input className="tk-input" style={{ minWidth: 120 }} name={`times_${p}`} defaultValue={b.bestTimes[p].join(", ")} placeholder="12:00, 19:30" aria-label={`${P_LABEL[p]} best times`} /></td>
                    <td><input className="tk-input" style={{ minWidth: 220 }} name={`tags_${p}`} defaultValue={b.hashtags[p].join(" ")} placeholder="#DubaiRealEstate #Rino" aria-label={`${P_LABEL[p]} hashtags`} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="tk-note">Language codes: en, ar, ru, es… Arabic captions are always flagged for a native check.</p>
        </section>

        <section className="tk-panel">
          <h3>Calls to action <small>used in captions and on creatives</small></h3>
          <div className="tk-form-row">
            <Input label="WhatsApp number (with country code)" name="ctaWhatsapp" v={b.cta.whatsappNumber} placeholder="+971…" />
            <Input label="Website" name="ctaWebsite" v={b.cta.website} placeholder="https://…" />
            <Input label="Spain properties website" name="ctaSpainWebsite" v={b.cta.spainWebsite} placeholder="https://…" />
            <Input label="Spain Business Formation website" name="ctaSpainBusiness" v={b.cta.spainBusinessWebsite} placeholder="https://spain.rinoinvest.com" />
            <Input label="CTA text" name="ctaText" v={b.cta.text} />
          </div>
        </section>

        <section className="tk-panel">
          <h3>Regulatory notes <small>Claude must follow these. Spain team to check.</small></h3>
          <Area label="Rules, one paragraph each" name="regulatoryNotes" v={b.regulatoryNotes} rows={8} />
        </section>

        <section className="tk-panel">
          <h3>Dubai advertising permit (Trakheesi) <small>compliance to confirm</small></h3>
          <div className="tk-form-row" style={{ alignItems: "end" }}>
            <Check label="Dubai listing posts need a permit number" name="permitRequired" v={b.permit.requiredForDubaiListings} />
            <Input label="Label printed before the number" name="permitLabel" v={b.permit.label} />
            <Check label="Show the permit QR code" name="qrRequired" v={b.permit.qrRequired} />
            <label className="tk-field">QR position
              <select className="tk-select" name="qrPosition" defaultValue={b.permit.qrPosition}>
                {QR_POSITIONS.map((q) => <option key={q} value={q}>{q}</option>)}
              </select>
            </label>
            <label className="tk-field">QR minimum size (px on 1080 wide)<input className="tk-input" type="number" min={80} name="qrMinPx" defaultValue={b.permit.qrMinPx} /></label>
            <Check label="Confirmed by compliance" name="permitConfirmed" v={b.permit.confirmedByCompliance} />
          </div>
          <p className="tk-note">A Dubai listing post without a permit number can’t be approved. The QR code is never covered by text or logos.</p>
        </section>

        <div><button className="tk-btn" type="submit">Save brand profile</button></div>
      </form>

      <PastPosts />
    </>
  );
}

function Area({ label, name, v, rows }: { label: string; name: string; v: string; rows: number }) {
  return <label className="tk-field" style={{ flex: 1 }}>{label}<textarea className="tk-input" name={name} defaultValue={v} rows={rows} style={{ resize: "vertical", fontFamily: "inherit", lineHeight: 1.5 }} /></label>;
}
function Input({ label, name, v, placeholder }: { label: string; name: string; v: string; placeholder?: string }) {
  return <label className="tk-field">{label}<input className="tk-input" name={name} defaultValue={v} placeholder={placeholder} /></label>;
}
function Check({ label, name, v }: { label: string; name: string; v: boolean }) {
  return <label className="tk-field" style={{ flexDirection: "row", alignItems: "center", gap: 8 }}><input type="checkbox" name={name} defaultChecked={v} />{label}</label>;
}
