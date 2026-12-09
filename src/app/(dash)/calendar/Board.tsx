"use client";
/* eslint-disable @next/next/no-img-element -- small thumbnails of generated creatives */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { moveToDayAction } from "../approvals/actions";

export type Chip = { id: number; time: string; title: string; status: string; statusLabel: string; color: string; format: string; platforms: string[]; thumb: string | null; locked: boolean; blocking: boolean };
export type Day = { key: string; label: string; dow: string; inMonth: boolean; today: boolean; past: boolean; chips: Chip[] };
export type Week = { days: Day[]; gaps: string[] };

const BADGE: Record<string, [string, string]> = { instagram: ["IG", "#c13584"], facebook: ["FB", "#1877f2"], linkedin: ["in", "#0a66c2"], tiktok: ["TT", "#111"], youtube: ["YT", "#d32f2f"] };
const FORMAT: Record<string, string> = { post: "Post", carousel: "Carousel", story: "Story", reel: "Reel", video: "Video" };

export function Board({ weeks, view }: { weeks: Week[]; view: "month" | "week" }) {
  const router = useRouter();
  const [over, setOver] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, start] = useTransition();

  const drop = (day: Day, e: React.DragEvent) => {
    e.preventDefault();
    setOver(null);
    const id = Number(e.dataTransfer.getData("text/tick-item"));
    if (!id || day.past) return;
    start(async () => {
      const err = await moveToDayAction(id, day.key);
      setMsg(err);
      router.refresh();
    });
  };

  return (
    <div className={`tk-cal tk-cal-v-${view}`} aria-busy={busy}>
      {msg && <div className="tk-panel tk-flash bad" role="alert">{msg}</div>}
      <div className="tk-cal-head">{["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <div key={d}>{d}</div>)}</div>
      {weeks.map((w) => (
        <div key={w.days[0].key} className="tk-cal-week">
          {w.gaps.length > 0 && <div className="tk-cal-gaps" role="note">Gaps: {w.gaps.join(" · ")}</div>}
          <div className="tk-cal-row">
            {w.days.map((d) => (
              <div key={d.key} className={`tk-cal-day${d.inMonth ? "" : " out"}${d.today ? " today" : ""}${d.past ? " past" : ""}${over === d.key ? " over" : ""}`}
                onDragOver={(e) => { if (!d.past) { e.preventDefault(); setOver(d.key); } }} onDragLeave={() => setOver((o) => (o === d.key ? null : o))} onDrop={(e) => drop(d, e)}>
                <div className="tk-cal-date"><span className="tk-cal-dow">{d.dow} </span>{d.label}</div>
                {d.chips.map((c) => (
                  <Link key={c.id} href={`/create?id=${c.id}`} className={`tk-cal-chip${c.locked ? " locked" : ""}`} style={{ ["--c" as string]: c.color }}
                    draggable={!c.locked} onDragStart={(e) => { e.dataTransfer.setData("text/tick-item", String(c.id)); e.dataTransfer.effectAllowed = "move"; }}
                    title={`${c.title}\n${c.statusLabel}${c.locked ? "" : " · drag to another day to reschedule"}`}>
                    {c.thumb ? <img src={c.thumb} alt="" loading="lazy" /> : <span className="tk-cal-nothumb" />}
                    <span className="tk-cal-chip-body">
                      <span className="tk-cal-chip-top">
                        <b>{c.time}</b>
                        {c.platforms.map((p) => <span key={p} className="tk-pbadge" style={{ background: BADGE[p]?.[1] }} aria-label={p}>{BADGE[p]?.[0] ?? p}</span>)}
                        {c.blocking && <span className="tk-cal-block" aria-label="blocking flag">!</span>}
                      </span>
                      <span className="tk-cal-chip-title">{FORMAT[c.format] ?? c.format} · {c.title}</span>
                      <span className="tk-cal-chip-status">{c.statusLabel}</span>
                    </span>
                  </Link>
                ))}
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
