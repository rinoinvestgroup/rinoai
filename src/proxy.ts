import { NextResponse, type NextRequest } from "next/server";
import { readSession, SESSION_COOKIE } from "@/lib/session";
import { canSee, homeFor } from "@/lib/roles";

// Pages need a signed-in user. Webhooks, cron and voice tools have their own secrets.
export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const session = await readSession(req.cookies.get(SESSION_COOKIE)?.value);

  if (pathname === "/login") {
    return session ? NextResponse.redirect(new URL(homeFor(session.role), req.url)) : NextResponse.next();
  }
  if (!session) {
    if (pathname.startsWith("/api/")) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
    return NextResponse.redirect(new URL("/login", req.url));
  }
  if (pathname === "/") return NextResponse.redirect(new URL(homeFor(session.role), req.url));
  if (!pathname.startsWith("/api/") && !canSee(session.role, pathname)) {
    return NextResponse.redirect(new URL(homeFor(session.role), req.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api/webhooks|api/cron|api/voice|api/auth|_next/static|_next/image|favicon.ico|icon.png|apple-icon.png|rino-logo.png|creatives/).*)"],
};
