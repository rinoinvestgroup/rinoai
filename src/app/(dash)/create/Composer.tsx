"use client";
/* eslint-disable @next/next/no-img-element -- previews show storage/rino_be images as they are */
import { useMemo, useRef, useState, useTransition } from "react";
import { TZDate } from "@date-fns/tz";
import type { ComposerItem } from "@/lib/content/composer-view";
import { Uploader } from "../library/Uploader";
import { composeAction, rewriteCaptionsAction, saveCaptionsAction, submitAction, type ActionResult } from "./actions";

type Listing = { id: string; title: string; area: string | null; market: string; price: number | null; currency: string | null; permit: string | null; photo: string | null; photoCount: number };
type Media = { id: number; kind: string; url: string; filename: string; width: number | null; height: number | null; durationSec: number | null };
export type ComposerData = {
  tz: string; listings: Listing[]; media: Media[]; facts: { file: string; facts: string[] }[];
  platforms: string[]; support: Record<string, string[]>; bestTimes: Record<string, string[]>;
  arabic: boolean; ai: string; storage: "local" | "blob"; canApprove: boolean;
  canva: { id: string; title: string; listing: boolean }[]; // ready Canva brand templates (Settings → Canva)
};
type OnImage = { kind?: string; media?: string; mediaIds?: number[]; headline?: string; facts?: string[]; bigNumber?: string; canvaTemplateId?: string; canvaTemplateTitle?: string; musicId?: number; trimStart?: number; trimEnd?: number; coverAt?: number };
type IdeaStart = { id: number; title: string; brief: string; kind: string; format: string; platforms: string[]; listingId: string | null };
export type ComposerStart = null
  | { kind: "item"; item: ComposerItem; brief: string; listingId: string | null; onImage: OnImage }
  | { kind: "idea"; idea: IdeaStart };

const FORMATS = [["post", "Post"], ["carousel", "Carousel"], ["story", "Story"], ["reel", "Reel / Short"], ["video", "Long video"]] as const;
const PL: Record<string, string> = { instagram: "Instagram", facebook: "Facebook", linkedin: "LinkedIn", tiktok: "TikTok", youtube: "YouTube" };
const KINDS = [["spain-business", "Spain Business tip"], ["insight", "Market insight"], ["company", "Company fact"], ["greeting", "Greeting"]] as const;
type SourceType = "listing" | "template" | "library";
type TplKind = (typeof KINDS)[number][0];

const pad = (n: number) => String(n).padStart(2, "0");
const toLocal = (iso: string, tz: string) => { const d = new TZDate(new Date(iso), tz); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const fromLocal = (s: string, tz: string) => {
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  return m ? new TZDate(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], 0, tz).toISOString() : null;
};
/** Next slot at one of `times` (Dubai time) at least 30 minutes from now. */
function nextSlot(times: string[], tz: string, fromDate?: string) {
  const now = Date.now() + 30 * 60e3;
  const base = fromDate ? new TZDate(new Date(fromLocal(`${fromDate}T00:00`, tz)!), tz) : new TZDate(new Date(), tz);
  for (let add = 0; add < 8; add++) {
    for (const t of [...times].sort()) {
      const [h, mi] = t.split(":").map(Number);
      const d = new TZDate(base.getFullYear(), base.getMonth(), base.getDate() + add, h, mi, 0, tz);
      if (+d > now) return toLocal(d.toISOString(), tz);
    }
  }
  return toLocal(new Date(now).toISOString(), tz);
}

const factsFor = (data: ComposerData, kind: TplKind) => {
  const by = (f: string) => data.facts.find((x) => x.file === f)?.facts ?? [];
  if (kind === "spain-business") return by("spain-business-formation.md");
  if (kind === "insight") return data.facts.flatMap((x) => x.facts).filter((f) => /\d/.test(f));
  if (kind === "company") return [...by("about-rino.md"), ...by("spain-properties.md"), ...by("dubai-properties.md")];
  return [];
};
const maxFacts = (kind: TplKind, format: string) => (kind === "spain-business" && format !== "story" ? (format === "reel" ? 4 : 3) : 1);
const secs = (v: string) => (v.trim() === "" || Number.isNaN(Number(v)) ? null : Math.max(0, Number(v)));
const fmtSec = (n: number | undefined) => (n == null ? "" : String(Math.round(n * 10) / 10));

export function Composer({ data, start }: { data: ComposerData; start: ComposerStart }) {
  const tz = data.tz;
  const init = useMemo(() => {
    const bizFacts = factsFor(data, "spain-business");
    const s = {
      format: "post", platforms: ["instagram", "facebook"], brief: "", source: "template" as SourceType,
      listingId: "", style: "branded" as "branded" | "photos", kind: "spain-business" as TplKind,
      headline: "3 things to know before opening a company in Spain", facts: bizFacts.slice(0, 3), bigNumber: "", mediaIds: [] as number[], when: "",
    };
    if (start?.kind === "item") {
      const o = start.onImage;
      Object.assign(s, { format: start.item.format, platforms: start.item.platforms, brief: start.brief, when: start.item.scheduledAt ? toLocal(start.item.scheduledAt, tz) : "" });
      if (o.media === "library") Object.assign(s, { source: "library", mediaIds: o.mediaIds ?? [] });
      else if (start.listingId) Object.assign(s, { source: "listing", listingId: start.listingId, style: o.media === "listing-photos" ? "photos" : "branded" });
      else Object.assign(s, { source: "template", kind: (KINDS.some((k) => k[0] === o.kind) ? o.kind : "company") as TplKind, headline: o.headline ?? "", facts: o.facts ?? [], bigNumber: o.bigNumber ?? "" });
    } else if (start?.kind === "idea") {
      const i = start.idea;
      Object.assign(s, { format: i.format, platforms: i.platforms.length ? i.platforms : s.platforms, brief: i.brief });
      if (i.listingId) Object.assign(s, { source: "listing", listingId: i.listingId, style: "branded" });
      else if (i.kind === "date") Object.assign(s, { kind: "greeting", headline: i.title.replace(/ greeting$/i, ""), facts: [] });
      else if (i.kind === "insight") { const f = factsFor(data, "insight")[0]; Object.assign(s, { kind: "insight", headline: "Why Spain", facts: f ? [f] : [], bigNumber: (f?.match(/[€$]?\d[\d,.]*\+?(?:\s?(?:million|%|bn|billion))?/i) ?? [""])[0] }); }
      else if (i.kind === "company") { const f = factsFor(data, "company")[0]; Object.assign(s, { kind: "company", headline: "RINO Invest Group", facts: f ? [f] : [] }); }
    }
    if (!s.when) s.when = nextSlot(data.bestTimes[s.platforms[0]] ?? ["12:00"], tz);
    return s;
  }, [data, start, tz]);

  const [format, setFormat] = useState(init.format);
  const [platforms, setPlatforms] = useState<string[]>(init.platforms);
  const [brief, setBrief] = useState(init.brief);
  const [source, setSource] = useState<SourceType>(init.source);
  const [listingId, setListingId] = useState(init.listingId);
  const [style, setStyle] = useState(init.style);
  const [kind, setKind] = useState<TplKind>(init.kind);
  const [headline, setHeadline] = useState(init.headline);
  const [facts, setFacts] = useState<string[]>(init.facts);
  const [bigNumber, setBigNumber] = useState(init.bigNumber);
  const [mediaIds, setMediaIds] = useState<number[]>(init.mediaIds);
  const [when, setWhen] = useState(init.when);
  const startCanva = start?.kind === "item" && start.onImage.canvaTemplateId ? { id: start.onImage.canvaTemplateId, title: start.onImage.canvaTemplateTitle ?? "Canva template" } : null;
  const [canva, setCanva] = useState<{ id: string; title: string } | null>(startCanva);
  const [market, setMarket] = useState<"all" | "spain" | "dubai">("all");
  const startO = start?.kind === "item" ? start.onImage : {};
  const [musicId, setMusicId] = useState<number | null>(startO.musicId ?? null);
  const [trimStart, setTrimStart] = useState(fmtSec(startO.trimStart));
  const [trimEnd, setTrimEnd] = useState(fmtSec(startO.trimEnd));
  const [coverAt, setCoverAt] = useState(fmtSec(startO.coverAt));
  const player = useRef<HTMLVideoElement>(null);
  const [q, setQ] = useState("");
  const [item, setItem] = useState<ComposerItem | null>(start?.kind === "item" ? start.item : null);
  const [captions, setCaptions] = useState<Record<string, string>>(item?.captions ?? {});
  const [tags, setTags] = useState<Record<string, string>>(Object.fromEntries(Object.entries(item?.hashtags ?? {}).map(([k, v]) => [k, v.join(" ")])));
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, startBusy] = useTransition();
  const ideaId = start?.kind === "idea" ? start.idea.id : undefined;

  const allowed = data.platforms.filter((p) => data.support[p]?.includes(format));
  const chosen = platforms.filter((p) => allowed.includes(p));
  const isVideo = format === "reel" || format === "video";
  const multi = format === "carousel";
  const kindFacts = factsFor(data, kind);
  const listing = data.listings.find((l) => l.id === listingId);
  const matching = data.listings.filter((l) => (market === "all" || l.market === market) && (!q || `${l.title} ${l.area}`.toLowerCase().includes(q.toLowerCase())));
  const shownListings = [...(listing && matching.includes(listing) ? [listing] : []), ...matching.filter((l) => l !== listing)].slice(0, 24); // chosen one first
  const shownMedia = data.media.filter((m) => (isVideo ? m.kind === "video" : m.kind === "image"));

  const apply = (r: ActionResult) => {
    if (r.item) {
      setItem(r.item);
      setCaptions(r.item.captions);
      setTags(Object.fromEntries(Object.entries(r.item.hashtags).map(([k, v]) => [k, v.join(" ")])));
      window.history.replaceState(null, "", `/create?id=${r.item.id}`);
    }
    setMsg(r.ok ? { ok: true, text: r.note ? r.note : "Done." } : { ok: false, text: r.error });
  };
  const input = () => ({
    id: item?.id, format, platforms: chosen, brief, scheduledAt: when ? fromLocal(when, tz) : null, canva: canvaUsable ? canva : null,
    musicId: format === "reel" && source !== "library" ? musicId : null,
    video: isVideo && source === "library" ? { trimStart: secs(trimStart), trimEnd: secs(trimEnd), coverAt: secs(coverAt) } : undefined,
    source: source === "listing" ? { type: "listing", listingId, style }
      : source === "library" ? { type: "library", mediaIds }
        : { type: "template", kind, headline, facts, bigNumber: kind === "insight" && bigNumber ? bigNumber : undefined },
  });
  const tagMap = () => Object.fromEntries(Object.entries(tags).map(([k, v]) => [k, v.split(/[\s,]+/).filter(Boolean)]));
  const run = (fn: () => Promise<ActionResult>) => { setMsg(null); startBusy(async () => apply(await fn())); };

  const togglePlatform = (p: string) => setPlatforms((x) => (x.includes(p) ? x.filter((y) => y !== p) : [...x, p]));
  const pickFormat = (f: string) => {
    setFormat(f);
    if (f === "video" && source !== "library") setSource("library");
    const ok = data.platforms.filter((p) => data.support[p]?.includes(f));
    if (!platforms.some((p) => ok.includes(p))) setPlatforms(ok.slice(0, 2));
  };
  const toggleFact = (f: string) => setFacts((x) => (x.includes(f) ? x.filter((y) => y !== f) : [...x, f].slice(-maxFacts(kind, format))));
  const toggleMedia = (id: number) => setMediaIds((x) => (x.includes(id) ? x.filter((y) => y !== id) : multi ? [...x, id].slice(0, 10) : [id]));
  const canvaUsable = format !== "reel" && ((source === "listing" && style === "branded") || source === "template");
  const music = data.media.filter((m) => m.kind === "audio");
  const pickedVideo = isVideo && source === "library" ? data.media.find((m) => m.id === mediaIds[0] && m.kind === "video") : undefined;
  const now = (set: (v: string) => void) => set(fmtSec(player.current?.currentTime ?? 0));
  const canvaChoices = data.canva.filter((t) => (source === "listing" ? t.listing : !t.listing));
  const blocking = item?.compliance?.flags.filter((f) => f.blocking) ?? [];

  return (
    <div className="tk-composer">
      <div className="tk-composer-form">
        <section className="tk-panel">
          <h3>1 · Format</h3>
          <div className="tk-seg">{FORMATS.map(([k, l]) => <button key={k} type="button" aria-pressed={format === k} onClick={() => pickFormat(k)}>{l}</button>)}</div>
          <h3 style={{ marginTop: 14 }}>2 · Platforms <small>only those that can publish a {format}</small></h3>
          <div className="tk-seg">
            {data.platforms.map((p) => (
              <button key={p} type="button" disabled={!allowed.includes(p)} aria-pressed={chosen.includes(p)} onClick={() => togglePlatform(p)} title={allowed.includes(p) ? "" : `${PL[p]} can't publish this format`}>{PL[p]}</button>
            ))}
          </div>
        </section>

        <section className="tk-panel">
          <h3>3 · Media</h3>
          <div className="tk-seg">
            <button type="button" aria-pressed={source === "listing"} disabled={format === "video"} onClick={() => setSource("listing")}>{format === "reel" ? "Reel from listing photos" : "Listing"}</button>
            <button type="button" aria-pressed={source === "template"} disabled={format === "video"} onClick={() => setSource("template")}>{format === "reel" ? "Reel from tip slides" : "Branded template"}</button>
            <button type="button" aria-pressed={source === "library"} onClick={() => setSource("library")}>{isVideo ? "Upload a video" : "Library / upload"}</button>
          </div>
          {format === "reel" && source !== "library" && <p className="tk-note">TICK makes a 9:16 reel (15–30 s): {source === "listing" ? "the listing's real photos with its price and facts" : "one slide per fact"}, ending on the Rino logo card.</p>}
          {format === "video" && <p className="tk-note">Long videos use a video from the Library.</p>}

          {source === "listing" && (
            <>
              <div className="tk-inline-form" style={{ marginTop: 10 }}>
                <input className="tk-input" placeholder="Search title or area" value={q} onChange={(e) => setQ(e.target.value)} />
                <select className="tk-select" value={market} onChange={(e) => setMarket(e.target.value as typeof market)} style={{ flex: "0 0 160px" }}>
                  <option value="all">Spain + Dubai</option><option value="spain">Spain</option><option value="dubai">Dubai (with permit)</option>
                </select>
              </div>
              <div className="tk-pick-grid">
                {shownListings.map((l) => (
                  <button key={l.id} type="button" className="tk-pick" aria-pressed={l.id === listingId} onClick={() => setListingId(l.id)}>
                    {l.photo ? <img src={l.photo} alt="" loading="lazy" /> : <span className="tk-item-empty">No photo</span>}
                    <span className="tk-pick-t">{l.title.split(/\s+\|\s+/)[0]}</span>
                    <span className="tk-pick-s">{l.market === "dubai" ? "Dubai" : "Spain"}{l.area ? ` · ${l.area}` : ""}{l.price ? ` · ${l.currency} ${l.price.toLocaleString("en-US")}` : ""}</span>
                    {l.permit && <span className="tk-pick-s">Permit {l.permit}</span>}
                  </button>
                ))}
              </div>
              {listing && format !== "reel" && (
                <div className="tk-seg" style={{ marginTop: 10 }}>
                  <button type="button" aria-pressed={style === "branded"} onClick={() => setStyle("branded")}>Branded (Rino template)</button>
                  <button type="button" aria-pressed={style === "photos"} disabled={listing.market === "dubai"} onClick={() => setStyle("photos")} title={listing.market === "dubai" ? "Dubai posts need the permit on the image" : ""}>Photos only</button>
                </div>
              )}
              <p className="tk-note">Only approved listings with photos; Dubai only with a DLD permit number. Real photos only.</p>
            </>
          )}

          {source === "template" && (
            <>
              <div className="tk-seg" style={{ marginTop: 10 }}>
                {KINDS.map(([k, l]) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => { setKind(k); setFacts(factsFor(data, k).slice(0, k === "greeting" ? 0 : maxFacts(k, format))); }}>{l}</button>)}
              </div>
              <label className="tk-field" style={{ marginTop: 10 }}>Headline on the image
                <input className="tk-input" maxLength={90} value={headline} onChange={(e) => setHeadline(e.target.value)} />
              </label>
              {kind === "insight" && (
                <label className="tk-field" style={{ marginTop: 8 }}>Big number (copy it from the fact)
                  <input className="tk-input" maxLength={30} value={bigNumber} onChange={(e) => setBigNumber(e.target.value)} />
                </label>
              )}
              {kind !== "greeting" && (
                <>
                  <p className="tk-note">Facts on the image: pick {maxFacts(kind, format) === 1 ? "1" : `up to ${maxFacts(kind, format)}`} from the knowledge files (no typed facts, rule 2).</p>
                  <div className="tk-facts">
                    {kindFacts.map((f) => (
                      <label key={f} className="tk-check"><input type="checkbox" checked={facts.includes(f)} onChange={() => toggleFact(f)} /> {f}</label>
                    ))}
                  </div>
                </>
              )}
            </>
          )}

          {canvaUsable && (data.canva.length > 0 || canva) && (
            <label className="tk-field" style={{ marginTop: 10 }}>Design
              <select className="tk-select" value={canva?.id ?? ""} onChange={(e) => { const t = data.canva.find((x) => x.id === e.target.value); setCanva(t ? { id: t.id, title: t.title } : null); }}>
                <option value="">Built-in Rino template (free)</option>
                {canva && !canvaChoices.some((t) => t.id === canva.id) && <option value={canva.id}>Canva: {canva.title}</option>}
                {canvaChoices.map((t) => <option key={t.id} value={t.id}>Canva: {t.title}</option>)}
              </select>
              {canva && <span className="tk-note" style={{ margin: "4px 0 0" }}>Canva fills the template from TICK&apos;s data. About US$0.10 per page in Canva API credits.</span>}
            </label>
          )}

          {source === "library" && (
            <>
              <p className="tk-note">{multi ? "Pick up to 10, in order." : "Pick one."} {isVideo ? "Videos" : "Photos"} from the Library, or upload new ones.</p>
              <div className="tk-pick-grid">
                {shownMedia.map((m) => (
                  <button key={m.id} type="button" className="tk-pick" aria-pressed={mediaIds.includes(m.id)} onClick={() => toggleMedia(m.id)}>
                    {m.kind === "video" ? <video src={m.url} muted playsInline preload="metadata" /> : <img src={m.url} alt="" loading="lazy" />}
                    <span className="tk-pick-t">{mediaIds.includes(m.id) && multi ? `${mediaIds.indexOf(m.id) + 1}. ` : ""}{m.filename}</span>
                  </button>
                ))}
                {!shownMedia.length && <p className="tk-note">No {isVideo ? "videos" : "photos"} yet. Upload below.</p>}
              </div>
              <details style={{ marginTop: 10 }}><summary className="tk-link">Upload new files</summary><Uploader mode={data.storage} /></details>
              {pickedVideo && (
                <div className="tk-trim">
                  <video ref={player} src={pickedVideo.url} controls playsInline preload="metadata" />
                  <p className="tk-note">Play to the spot you want, then press a button. {pickedVideo.durationSec ? `Length ${pickedVideo.durationSec.toFixed(1)} s.` : ""}</p>
                  <div className="tk-trim-row">
                    <label className="tk-field">Start (s)<input className="tk-input" inputMode="decimal" value={trimStart} onChange={(e) => setTrimStart(e.target.value)} placeholder="0" /></label>
                    <button type="button" className="tk-btn ghost small" onClick={() => now(setTrimStart)}>Start here</button>
                    <label className="tk-field">End (s)<input className="tk-input" inputMode="decimal" value={trimEnd} onChange={(e) => setTrimEnd(e.target.value)} placeholder="end" /></label>
                    <button type="button" className="tk-btn ghost small" onClick={() => now(setTrimEnd)}>End here</button>
                    <label className="tk-field">Cover at (s)<input className="tk-input" inputMode="decimal" value={coverAt} onChange={(e) => setCoverAt(e.target.value)} placeholder="first frame" /></label>
                    <button type="button" className="tk-btn ghost small" onClick={() => now(setCoverAt)}>Cover = this frame</button>
                  </div>
                  <p className="tk-note">Times are on the original video. Each platform&apos;s limits (length, size, shape) are checked when you press Make it.</p>
                </div>
              )}
            </>
          )}

          {format === "reel" && source !== "library" && (
            <label className="tk-field" style={{ marginTop: 10 }}>Music <small>optional</small>
              <select className="tk-select" value={musicId ?? ""} onChange={(e) => setMusicId(e.target.value ? Number(e.target.value) : null)}>
                <option value="">No music</option>
                {music.map((m) => <option key={m.id} value={m.id}>{m.filename}</option>)}
              </select>
              <span className="tk-note" style={{ margin: "4px 0 0" }}>{music.length ? "Royalty-free tracks only." : "No tracks yet: upload a royalty-free MP3 or M4A in the Library to use one."}</span>
            </label>
          )}
        </section>

        <section className="tk-panel">
          <h3>4 · Notes for the writer <small>optional</small></h3>
          <textarea className="tk-input" rows={2} maxLength={500} placeholder="e.g. focus on the sea view; mention our Málaga office" value={brief} onChange={(e) => setBrief(e.target.value)} />
          <h3 style={{ marginTop: 14 }}>5 · When <small>Dubai time</small></h3>
          <div className="tk-inline-form">
            <input className="tk-input" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
            <button type="button" className="tk-btn ghost" onClick={() => setWhen(nextSlot(data.bestTimes[chosen[0]] ?? ["12:00"], tz))}>Best time</button>
          </div>
          <div className="tk-besttimes">
            {chosen.map((p) => (
              <span key={p}>{PL[p]}: {data.bestTimes[p].map((t) => <button key={t} type="button" className="tk-link" onClick={() => setWhen(`${when.slice(0, 10)}T${t}`)}>{t}</button>)}</span>
            ))}
          </div>
        </section>

        <div className="tk-composer-actions">
          {!item ? (
            <button className="tk-btn" disabled={busy || !chosen.length} onClick={() => run(() => composeAction(input(), { ideaId }))}>{busy ? "Working…" : "Make it"}</button>
          ) : (
            <>
              <button className="tk-btn ghost" disabled={busy} onClick={() => run(() => composeAction(input(), { keepCaptions: true }))}>Update image</button>
              <button className="tk-btn ghost" disabled={busy} onClick={() => run(() => rewriteCaptionsAction(item.id))}>Rewrite captions</button>
              <button className="tk-btn ghost" disabled={busy} onClick={() => run(() => saveCaptionsAction(item.id, captions, tagMap()))}>Save draft</button>
              <button className="tk-btn" disabled={busy || item.status === "needs_review"} onClick={() => run(() => submitAction(item.id, captions, tagMap()))}>{item.status === "needs_review" ? "Waiting for approval" : "Send for approval"}</button>
            </>
          )}
          <span className="tk-note" style={{ margin: 0 }}>Writer: {data.ai}</span>
        </div>
        {msg && <div className={`tk-panel tk-flash ${msg.ok ? "" : "bad"}`} role="status">{msg.text}</div>}
      </div>

      <div className="tk-composer-preview">
        {!item && <div className="tk-panel">Press <b>Make it</b>: TICK saves a draft, makes the image and writes a caption for every platform. You can edit everything after.</div>}
        {item && (
          <>
            <section className="tk-panel">
              <h3>Status <small>{item.trackingCode} · written by {item.writtenBy ?? "-"}</small></h3>
              <ComplianceBox item={item} />
              {blocking.length > 0 && <p className="tk-note">Blocking flags must be fixed before anyone can approve.</p>}
            </section>
            {chosen.map((p) => (
              <section key={p} className="tk-panel tk-preview-row">
                <Phone platform={p} format={format} item={item} caption={captions[p] ?? ""} title={captions.youtube_title} tags={tags[p] ?? ""} />
                <div className="tk-caption-edit">
                  <h3>{PL[p]} caption <small>{(captions[p] ?? "").length} chars</small></h3>
                  {p === "youtube" && <input className="tk-input" maxLength={100} placeholder="Title" value={captions.youtube_title ?? ""} onChange={(e) => setCaptions({ ...captions, youtube_title: e.target.value })} style={{ marginBottom: 6 }} />}
                  <textarea className="tk-input" rows={9} value={captions[p] ?? ""} onChange={(e) => setCaptions({ ...captions, [p]: e.target.value })} />
                  <input className="tk-input" style={{ marginTop: 6 }} placeholder="hashtags / tags, space separated" value={tags[p] ?? ""} onChange={(e) => setTags({ ...tags, [p]: e.target.value })} />
                  {p === "instagram" && data.arabic && (
                    <>
                      <h3 style={{ marginTop: 10 }}>Arabic <small className="tk-warn-text">needs native check</small></h3>
                      <textarea className="tk-input" dir="rtl" lang="ar" rows={5} value={captions.instagram_ar ?? ""} placeholder={captions.instagram_ar ? "" : "Arabic is written by AI only (no AI key set)"} onChange={(e) => setCaptions({ ...captions, instagram_ar: e.target.value })} />
                    </>
                  )}
                </div>
              </section>
            ))}
          </>
        )}
      </div>
    </div>
  );
}

function ComplianceBox({ item }: { item: ComposerItem }) {
  const c = item.compliance;
  if (!c) return <p className="tk-note">Not checked yet.</p>;
  const nums = c.numbersChecked.length;
  const untraced = c.numbersChecked.filter((n) => !n.traced).length;
  return (
    <div className="tk-flags">
      <div className="tk-flag ok">✓ {nums ? `${nums - untraced} of ${nums} numbers traced to listing data / knowledge` : "No numbers in the captions"}</div>
      {c.permitOk === true && <div className="tk-flag ok">✓ DLD permit number on the image and in every caption</div>}
      {c.flags.map((f, i) => <div key={i} className={`tk-flag ${f.blocking ? "no" : "warn"}`}>{f.blocking ? "✗" : "!"} {f.message}</div>)}
      {!c.flags.some((f) => f.blocking) && <div className="tk-flag ok">✓ No blocking issues</div>}
    </div>
  );
}

/** A rough phone-frame preview per platform. */
function Phone({ platform, format, item, caption, title, tags }: { platform: string; format: string; item: ComposerItem; caption: string; title?: string; tags: string }) {
  const tall = format === "story" || format === "reel";
  const a = item.assets.find((x) => x.kind !== "thumbnail") ?? item.assets[0];
  const poster = item.assets.find((x) => x.role === "cover")?.url;
  const tagLine = tags.split(/[\s,]+/).filter(Boolean).map((t) => `#${t.replace(/^#/, "")}`).join(" ");
  const media = a ? (a.kind === "video" ? <video src={a.url} poster={poster} muted playsInline controls preload="metadata" /> : <img src={a.url} alt="" />) : <div className="tk-item-empty">No media</div>;
  return (
    <div className={`tk-phone tk-phone-${platform} ${tall ? "tall" : ""}`} aria-label={`${PL[platform]} preview`}>
      <div className="tk-phone-top"><b>{PL[platform]}</b><span>rinoinvestgroup</span></div>
      <div className="tk-phone-media">
        {media}
        {item.assets.filter((x) => x.kind !== "thumbnail").length > 1 && <span className="tk-phone-count">1/{item.assets.length}</span>}
        {tall && platform !== "youtube" && caption && <p className="tk-phone-overlay">{caption.split("\n")[0]}</p>}
      </div>
      {!tall && (
        <div className="tk-phone-cap">
          {platform === "youtube" && <b>{title}</b>}
          <p>{caption.length > 260 ? `${caption.slice(0, 260)}… more` : caption}</p>
          {tagLine && <p className="tk-phone-tags">{tagLine}</p>}
        </div>
      )}
      {tall && platform === "youtube" && <div className="tk-phone-cap"><b>{title}</b></div>}
    </div>
  );
}
