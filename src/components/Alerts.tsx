import { openAlerts } from "@/lib/metrics";

export async function AlertList({ filter }: { filter?: (rule: string) => boolean }) {
  const list = (await openAlerts(30)).filter((a) => !filter || filter(a.rule));
  if (!list.length) return <p className="tk-note" style={{ marginTop: 0 }}>No open alerts. 👍</p>;
  return (
    <div className="tk-alerts">
      {list.slice(0, 10).map((a) => (
        <div key={a.id} className={`tk-alert ${a.severity}`}>
          <i />
          <span>{a.message}</span>
          <time>{new Date(a.fired_at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: process.env.DISPLAY_TIMEZONE || "Asia/Dubai" })}</time>
        </div>
      ))}
    </div>
  );
}
