/* eslint-disable @next/next/no-img-element -- generated creatives and listing photos, already sized */
import Link from "next/link";
import { TZDate } from "@date-fns/tz";
import { requireRole } from "@/lib/auth";
import { TZ } from "@/lib/env";
import { canApprove } from "@/lib/roles";
import { itemsWithStatus, PLATFORM_LABEL, STATUS_COLOR, STATUS_LABEL, type ItemWithAssets } from "@/lib/content/queries";
import { isClean, STANDING_FLAGS } from "@/lib/content/approve";
import { PageHead } from "@/components/PageHead";
import { SubmitButton } from "@/components/SubmitButton";
import { approveAction, approveCleanAction, fixAction, rescheduleAction, skipAction } from "./actions";

/** Items whose time has passed (computed once per request, outside render). */
const passedIds = (items: ItemWithAssets[], now = Date.now()) => new Set(items.filter((i) => i.scheduledAt && +i.scheduledAt < now).map((i) => i.id));
const pad = (n: number) => String(n).padStart(2, "0");
const localInput = (d: Date, tz: string) => { const t = new TZDate(d, tz); return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}T${pad(t.getHours())}:${pad(t.getMinutes())}`; };
const CAPTION_ORDER = ["instagram", "instagram_ar", "facebook", "linkedin", "tiktok", "youtube_title", "youtube"];
const CAPTION_LABEL: Record<string, string> = { ...PLATFORM_LABEL, instagram_ar: "Instagram (Arabic)", youtube_title: "YouTube title", youtube: "YouTube description" };

export default async function ApprovalsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const me = await requireRole();
  const sp = await searchParams;
  const tz = TZ();
  const approver = canApprove(me.role);
  const items = await itemsWithStatus("needs_review", "changes_requested");
  const passed = passedIds(items);
  const clean = items.filter((i) => isClean(i) && !passed.has(i.id));
  const cleanWithArabic = clean.filter((i) => i.captions?.instagram_ar).length;

  return (
    <>
      <PageHead title="Approvals" sub={items.length ? `${items.length} waiting · ${clean.length} clean` : "Nothing waiting"}
        action={approver && clean.length > 0 ? (
          <form action={approveCleanAction}>
            <input type="hidden" name="back" value="/approvals" />
            <SubmitButton pending="Approving…" title={cleanWithArabic ? `${cleanWithArabic} of them have Arabic captions not yet checked by a native speaker` : ""}>Approve all clean items ({clean.length})</SubmitButton>
          </form>
        ) : undefined} />
      {sp.ok && <div className="tk-panel tk-flash">{sp.ok}</div>}
      {sp.err && <div className="tk-panel tk-flash bad">{sp.err}</div>}
      {!approver && <p className="tk-note">You can fix, move or skip items. Approving is for approvers and admins.</p>}
      {approver && clean.length > 0 && cleanWithArabic > 0 && <p className="tk-note">&ldquo;Clean&rdquo; = no blocking flags and only the standing reminders (WhatsApp number, permit rules, Arabic check). {cleanWithArabic} clean item{cleanWithArabic === 1 ? " has" : "s have"} Arabic not yet checked by a native speaker.</p>}

      <div className="tk-queue">
        {items.map((i) => <Card key={i.id} item={i} tz={tz} approver={approver} passed={passed.has(i.id)} />)}
      </div>
      {!items.length && <div className="tk-panel">All caught up. New items arrive with the Monday plan, from Ideas, or from Create.</div>}
    </>
  );
}

function Card({ item, tz, approver, passed }: { item: ItemWithAssets; tz: string; approver: boolean; passed: boolean }) {
  const flags = item.compliance?.flags ?? [];
  const blocking = flags.filter((f) => f.blocking);
  const warnings = flags.filter((f) => !f.blocking);
  const when = item.scheduledAt ? new Intl.DateTimeFormat("en-GB", { timeZone: tz, weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(item.scheduledAt) : "No time";
  const anchor = `i${item.id}`;
  const hidden = <><input type="hidden" name="id" value={item.id} /><input type="hidden" name="back" value="/approvals" /><input type="hidden" name="anchor" value={anchor} /></>;
  const captionKeys = CAPTION_ORDER.filter((k) => item.captions?.[k]);
  return (
    <article id={anchor} className="tk-panel tk-qcard">
      <header className="tk-qhead">
        <div>
          <div className="tk-item-meta">
            <b>{when}</b>
            <span className="tk-chip" style={{ ["--c" as string]: STATUS_COLOR[item.status] }}>{STATUS_LABEL[item.status]}</span>
            {blocking.length > 0 && <span className="tk-chip" style={{ ["--c" as string]: "var(--bad)" }}>{blocking.length} blocking</span>}
            {passed && <span className="tk-chip" style={{ ["--c" as string]: "var(--bad)" }}>Time passed: reschedule</span>}
          </div>
          <h3 className="tk-qtitle">{item.brief}</h3>
          <div className="tk-note" style={{ margin: 0 }}>{item.format} · {item.platforms.map((p) => PLATFORM_LABEL[p] ?? p).join(" + ")} · {item.trackingCode} · written by {item.writtenBy ?? "-"}</div>
          {item.why && <div className="tk-note" style={{ margin: "4px 0 0" }}><b>Why:</b> {item.why}</div>}
        </div>
      </header>

      {item.assets.length > 0 ? (
        <div className="tk-qmedia">
          {item.assets.map((a) => a.kind === "video" ? <video key={a.id} src={a.url} controls playsInline preload="metadata" /> : <img key={a.id} src={a.url} alt="" loading="lazy" />)}
        </div>
      ) : <div className="tk-item-empty tk-qempty">No image or video yet</div>}

      {item.hook && <p className="tk-qhook">“{item.hook}”</p>}

      <div className="tk-qcaps">
        {captionKeys.map((k, n) => (
          <details key={k} open={n === 0}>
            <summary>{CAPTION_LABEL[k] ?? k} <span className="dim">· {item.captions[k].length} chars</span></summary>
            <p dir={k.endsWith("_ar") ? "rtl" : undefined} lang={k.endsWith("_ar") ? "ar" : undefined}>{item.captions[k]}</p>
            {item.hashtags?.[k] && item.hashtags[k].length > 0 && <p className="tk-phone-tags">{item.hashtags[k].map((t) => `#${t}`).join(" ")}</p>}
          </details>
        ))}
      </div>

      {(blocking.length > 0 || warnings.length > 0) && (
        <div className="tk-flags">
          {blocking.map((f, n) => <div key={`b${n}`} className="tk-flag no">✗ {f.message}</div>)}
          {warnings.map((f, n) => <div key={`w${n}`} className={`tk-flag warn ${STANDING_FLAGS.includes(f.code) ? "dim" : ""}`}>! {f.message}</div>)}
        </div>
      )}

      <div className="tk-qactions">
        <form action={approveAction}>{hidden}
          <SubmitButton pending="Approving…" disabled={!approver || blocking.length > 0 || passed} title={!approver ? "Approvers and admins only" : blocking.length ? "Fix the blocking flags first" : passed ? "Reschedule first" : ""}>Approve</SubmitButton>
        </form>
        <details className="tk-qmore">
          <summary className="tk-btn ghost">Fix</summary>
          <form action={fixAction} className="tk-qform">{hidden}
            <textarea className="tk-input" name="note" rows={3} required maxLength={1000} placeholder="What should change? e.g. shorter, mention our Málaga office, less formal" />
            <SubmitButton pending="Rewriting…">Rewrite this item</SubmitButton>
          </form>
        </details>
        <details className="tk-qmore">
          <summary className="tk-btn ghost">Reschedule</summary>
          <form action={rescheduleAction} className="tk-qform">{hidden}
            <input className="tk-input" type="datetime-local" name="when" required defaultValue={item.scheduledAt ? localInput(item.scheduledAt, tz) : ""} />
            <SubmitButton pending="Saving…">Save time</SubmitButton>
          </form>
        </details>
        <form action={skipAction}>{hidden}<SubmitButton className="tk-btn ghost" pending="Skipping…">Skip</SubmitButton></form>
        <Link className="tk-link" href={`/create?id=${item.id}`}>Edit in Create →</Link>
      </div>
    </article>
  );
}
