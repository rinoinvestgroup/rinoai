import { redirect } from "next/navigation";
import { sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRole } from "@/lib/auth";

/** Home: Approvals if anything is waiting, otherwise Calendar. */
export default async function Home() {
  await requireRole();
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.contentItems).where(sql`${schema.contentItems.status} = 'needs_review'`);
  redirect(n > 0 ? "/approvals" : "/calendar");
}
