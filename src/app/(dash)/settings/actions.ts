"use server";
import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireRole } from "@/lib/auth";
import { JOBS, type JobName } from "@/jobs";
import { ROLES, type Role } from "@/lib/roles";

export async function runJobAction(form: FormData) {
  await requireRole("admin", "approver");
  const job = String(form.get("job")) as JobName;
  if (job in JOBS) await JOBS[job].run();
  revalidatePath("/", "layout");
}

export async function createUserAction(form: FormData) {
  await requireRole("admin");
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const name = String(form.get("name") ?? "").trim();
  const password = String(form.get("password") ?? "");
  const role = String(form.get("role")) as Role;
  if (!email || !name || password.length < 8 || !ROLES.includes(role)) return;
  await db.insert(schema.users).values({ email, name, role, passwordHash: await bcrypt.hash(password, 10) })
    .onConflictDoNothing({ target: schema.users.email });
  revalidatePath("/settings/users");
}

export async function updateUserAction(form: FormData) {
  const me = await requireRole("admin");
  const id = Number(form.get("id"));
  const role = String(form.get("role")) as Role;
  const password = String(form.get("password") ?? "");
  const patch: Partial<typeof schema.users.$inferInsert> = {
    role: id === me.uid ? "admin" : ROLES.includes(role) ? role : undefined, // you can't remove your own admin role
    active: id === me.uid ? true : form.get("active") === "on", // or lock yourself out
  };
  if (password.length >= 8) patch.passwordHash = await bcrypt.hash(password, 10);
  await db.update(schema.users).set(patch).where(eq(schema.users.id, id));
  revalidatePath("/settings/users");
}
