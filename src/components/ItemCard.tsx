import type { ItemWithAssets } from "@/lib/content/queries";
import { STATUS_COLOR, STATUS_LABEL, PLATFORM_LABEL } from "@/lib/content/queries";
import { TZ } from "@/lib/env";

/** Compact card for one content item (thumbnail, time, platforms, status, first lines of the caption). */
export function ItemCard({ item, showCaption = true }: { item: ItemWithAssets; showCaption?: boolean }) {
  const thumb = item.assets[0]?.url;
  const when = item.scheduledAt ? new Intl.DateTimeFormat("en-GB", { timeZone: TZ(), weekday: "short", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }).format(item.scheduledAt) : "No time";
  const blocking = item.compliance?.flags.filter((f) => f.blocking).length ?? 0;
  return (
    <article className="tk-item">
      {/* eslint-disable-next-line @next/next/no-img-element -- generated creatives, already sized */}
      {thumb ? <img src={thumb} alt="" className="tk-item-thumb" loading="lazy" /> : <div className="tk-item-thumb tk-item-empty">No image</div>}
      <div className="tk-item-body">
        <div className="tk-item-meta">
          <span>{when}</span>
          <span className="tk-chip" style={{ ["--c" as string]: STATUS_COLOR[item.status] ?? "var(--faint)" }}>{STATUS_LABEL[item.status] ?? item.status}</span>
          {blocking > 0 && <span className="tk-chip" style={{ ["--c" as string]: "var(--bad)" }}>{blocking} blocking</span>}
        </div>
        <div className="tk-item-title">{item.brief}</div>
        <div className="tk-note" style={{ margin: 0 }}>{item.format} · {item.platforms.map((p) => PLATFORM_LABEL[p] ?? p).join(" + ")} · {item.trackingCode}</div>
        {showCaption && item.captions?.instagram && <p className="tk-item-caption">{item.captions.instagram}</p>}
      </div>
    </article>
  );
}
