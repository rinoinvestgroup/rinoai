import { requireRole } from "@/lib/auth";
import { PageHead } from "@/components/PageHead";

export default async function ResultsPage() {
  await requireRole();
  return (
    <>
      <PageHead title="Results" sub="Coming in Step 8" />
      <div className="tk-panel">Per-post results (reach, likes, comments, saves, clicks) arrive in Step 8, once posts are published.</div>
    </>
  );
}
