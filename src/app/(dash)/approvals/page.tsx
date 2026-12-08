import { requireRole } from "@/lib/auth";
import { itemsWithStatus } from "@/lib/content/queries";
import { PageHead } from "@/components/PageHead";
import { ItemCard } from "@/components/ItemCard";

// Read-only queue for now; Approve / Fix / Reschedule / Skip arrive in Step 5.
export default async function ApprovalsPage() {
  await requireRole();
  const items = await itemsWithStatus("needs_review", "changes_requested");
  return (
    <>
      <PageHead title="Approvals" sub={items.length ? `${items.length} waiting for approval` : "Nothing waiting"} />
      <div className="tk-items">{items.map((i) => <ItemCard key={i.id} item={i} />)}</div>
      {!items.length && <div className="tk-panel">All caught up. New items arrive with the Monday plan or from Create.</div>}
    </>
  );
}
