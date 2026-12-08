import { requireRole } from "@/lib/auth";
import { PageHead } from "@/components/PageHead";

export default async function IdeasPage() {
  await requireRole();
  return (
    <>
      <PageHead title="Ideas" sub="Coming in Step 4" />
      <div className="tk-panel">Weekly suggestions and a “Suggest 10 ideas” button arrive in Step 4.</div>
    </>
  );
}
