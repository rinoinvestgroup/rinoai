import { NextResponse, type NextRequest } from "next/server";
import { readSession, SESSION_COOKIE } from "@/lib/session";
import { canSee, homeFor } from "@/lib/roles";

// Pages need a signed-in user. Cron and webhooks have their own secrets.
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
  if (pathname !== "/" && !pathname.startsWith("/api/") && !canSee(session.role, pathname)) {
    return NextResponse.redirect(new URL(homeFor(session.role), req.url));
  }
  return NextResponse.next();
}

export const config = {
  // creatives/ = rendered images and uploads (random file names); platforms must be able to fetch them.
  // api/library/upload checks the session itself: the proxy would cut request bodies at 10 MB (proxyClientMaxBodySize).
  matcher: ["/((?!api/webhooks|api/cron|api/auth|api/library/upload|_next/static|_next/image|favicon.ico|icon.png|apple-icon.png|rino-logo.png|creatives/).*)"],
};
