import { TZDate } from "@date-fns/tz";
import { requireRole } from "@/lib/auth";
import { TZ } from "@/lib/env";
import { itemsBetween } from "@/lib/content/queries";
import { PageHead } from "@/components/PageHead";
import { ItemCard } from "@/components/ItemCard";

// Simple 2-week list for now; month/week views with drag-to-reschedule come in Step 5.
const GROUPS: Record<string, string[]> = { scheduled: ["approved", "scheduled"], published: ["published"], failed: ["failed"], draft: ["draft", "idea"], waiting: ["needs_review", "changes_requested"] };

export default async function CalendarPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireRole();
  const status = (await searchParams).status;
  const only = status ? GROUPS[status] : undefined;
  const tz = TZ();
  const now = new TZDate(new Date(), tz);
  const monday = new TZDate(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7), 0, 0, 0, tz);
  const end = new TZDate(monday.getFullYear(), monday.getMonth(), monday.getDate() + 14, 0, 0, 0, tz);
  const items = (await itemsBetween(new Date(monday.getTime()), new Date(end.getTime()))).filter((i) => !only || only.includes(i.status));
  const days = Array.from({ length: 14 }, (_, i) => new TZDate(monday.getFullYear(), monday.getMonth(), monday.getDate() + i, 0, 0, 0, tz));
  const key = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(d);
  return (
    <>
      <PageHead title="Calendar" sub={only ? `This week and next · only “${status}”` : "This week and next. Month view and drag-to-reschedule come in Step 5."} action={only ? <a className="tk-btn ghost small" href="/calendar">Show all</a> : undefined} />
      {!items.length && <div className="tk-panel tk-section">Nothing planned yet. The weekly plan runs on Mondays at 07:00 (Dubai), or press “Run now” on <a className="tk-link" href="/settings">Settings</a> → Content.</div>}
      <div className="tk-days">
        {days.map((d) => {
          const list = items.filter((i) => i.scheduledAt && key(i.scheduledAt) === key(d));
          if (!list.length) return null;
          return (
            <section key={key(d)} className="tk-section">
              <h2>{new Intl.DateTimeFormat("en-GB", { timeZone: tz, weekday: "long", day: "numeric", month: "short" }).format(d)}</h2>
              <div className="tk-items">{list.map((i) => <a key={i.id} href={`/create?id=${i.id}`} className="tk-card-link"><ItemCard item={i} showCaption={false} /></a>)}</div>
            </section>
          );
        })}
      </div>
    </>
  );
}
