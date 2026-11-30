import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { db, schema } from "@/db";
import { eq } from "drizzle-orm";
import { signSession, SESSION_COOKIE } from "@/lib/session";
import { homeFor, type Role } from "@/lib/roles";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const form = await req.formData();
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");
  const back = (error: string) => NextResponse.redirect(new URL(`/login?error=${encodeURIComponent(error)}`, req.url), 303);

  const user = await db.query.users.findFirst({ where: eq(schema.users.email, email) });
  if (!user || !user.active || !(await bcrypt.compare(password, user.passwordHash))) return back("Wrong email or password");

  const token = await signSession({ uid: user.id, email: user.email, name: user.name, role: user.role as Role, team: user.team });
  const res = NextResponse.redirect(new URL(homeFor(user.role as Role), req.url), 303);
  res.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 7,
  });
  return res;
}
