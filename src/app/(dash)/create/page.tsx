import { requireRole } from "@/lib/auth";
import { PageHead } from "@/components/PageHead";

export default async function CreatePage() {
  await requireRole();
  return (
    <>
      <PageHead title="Create" sub="Coming in Step 3" />
      <div className="tk-panel">The post composer (any format, any platform, AI captions, phone previews) arrives in Step 3.</div>
    </>
  );
}
