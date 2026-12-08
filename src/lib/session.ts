import { SignJWT, jwtVerify } from "jose";
import { normalizeRole, type Role } from "./roles";

export const SESSION_COOKIE = "tick_session";
export type Session = { uid: number; email: string; name: string; role: Role; team: string | null };

function key() {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 16) throw new Error("AUTH_SECRET must be set (at least 16 characters).");
  return new TextEncoder().encode(s);
}

export async function signSession(s: Session) {
  return new SignJWT({ ...s }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("7d").sign(key());
}

export async function readSession(token: string | undefined): Promise<Session | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key());
    const s = payload as unknown as Session;
    return { ...s, role: normalizeRole(s.role) }; // sessions from before the scope reset carry old role names
  } catch {
    return null;
  }
}
