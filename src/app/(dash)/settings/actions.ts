"use server";
import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRole } from "@/lib/auth";
import { saveSettings, getSettings } from "@/lib/settings";
import { JOBS, type JobName } from "@/jobs";
import { ROLES, type Role } from "@/lib/roles";

export async function runJobAction(form: FormData) {
  await requireRole("head");
  const job = String(form.get("job")) as JobName;
  if (job in JOBS) await JOBS[job].run();
  revalidatePath("/settings");
}

export async function saveSettingsAction(form: FormData) {
  await requireRole("head");
  const num = (k: string, f: number) => { const v = Number(form.get(k)); return Number.isFinite(v) && form.get(k) !== "" ? v : f; };
  const cur = await getSettings();
  await saveSettings({
    followupMinutes: num("followupMinutes", cur.followupMinutes),
    escalateMinutes: num("escalateMinutes", cur.escalateMinutes),
    silentSourceHours: num("silentSourceHours", cur.silentSourceHours),
    overspendPct: num("overspendPct", cur.overspendPct),
    cplSpikePct: num("cplSpikePct", cur.cplSpikePct),
    speedTargetMin: num("speedTargetMin", cur.speedTargetMin),
    dailyBudgetAed: { meta: num("budgetMeta", cur.dailyBudgetAed.meta), linkedin: num("budgetLinkedin", cur.dailyBudgetAed.linkedin) },
    businessHours: { start: num("hoursStart", cur.businessHours.start), end: num("hoursEnd", cur.businessHours.end) },
  });
  revalidatePath("/", "layout");
}

export async function saveAgentAction(form: FormData) {
  await requireRole("head");
  const id = Number(form.get("id"));
  const team = String(form.get("team") ?? "");
  await db.update(schema.agents).set({
    team: team === "properties" || team === "spain" ? team : null,
    isHead: form.get("isHead") === "on",
    active: form.get("active") === "on",
  }).where(eq(schema.agents.id, id));
  // Leads keep their own team if Bitrix24 set one; otherwise they follow the agent
  await db.execute(sql`update leads set team = a.team from agents a where leads.assigned_to = a.bitrix_user_id and a.id = ${id} and leads.team is distinct from a.team`);
  await db.execute(sql`update deals set team = a.team from agents a where deals.assigned_to = a.bitrix_user_id and a.id = ${id}`);
  revalidatePath("/", "layout");
}

export async function createUserAction(form: FormData) {
  await requireRole("head");
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const name = String(form.get("name") ?? "").trim();
  const password = String(form.get("password") ?? "");
  const role = String(form.get("role")) as Role;
  const team = String(form.get("team") ?? "") || null;
  if (!email || !name || password.length < 8 || !ROLES.includes(role)) return;
  await db.insert(schema.users).values({ email, name, role, team, passwordHash: await bcrypt.hash(password, 10) })
    .onConflictDoNothing({ target: schema.users.email });
  revalidatePath("/settings");
}

export async function updateUserAction(form: FormData) {
  const me = await requireRole("head");
  const id = Number(form.get("id"));
  const role = String(form.get("role")) as Role;
  const password = String(form.get("password") ?? "");
  const patch: Partial<typeof schema.users.$inferInsert> = {
    role: ROLES.includes(role) ? role : undefined,
    team: String(form.get("team") ?? "") || null,
    active: id === me.uid ? true : form.get("active") === "on", // you can't lock yourself out
  };
  if (password.length >= 8) patch.passwordHash = await bcrypt.hash(password, 10);
  await db.update(schema.users).set(patch).where(eq(schema.users.id, id));
  revalidatePath("/settings");
}

export async function resolveAlertAction(form: FormData) {
  await requireRole("head", "sales_head");
  await db.update(schema.alerts).set({ resolvedAt: new Date() }).where(eq(schema.alerts.id, Number(form.get("id"))));
  revalidatePath("/", "layout");
}
