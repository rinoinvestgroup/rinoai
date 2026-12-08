"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { env } from "@/lib/env";
import { publisher, savePublishing, PLATFORMS, type Platform } from "@/lib/publish";

const back = () => revalidatePath("/settings/accounts");
const appUrl = () => (env("APP_URL") ?? "http://localhost:3000").replace(/\/$/, "");

export async function testConnectionAction() {
  await requireRole("admin");
  const p = publisher();
  const st = await p.status();
  let message = st.ok ? `Key works · plan ${st.plan ?? "?"}${st.usage.unlimited ? " · unlimited uploads" : st.usage.limit != null ? ` · ${st.usage.used ?? 0}/${st.usage.limit} uploads used` : ""}` : `Failed: ${st.reason}`;
  if (st.ok) {
    try {
      const a = await p.accounts();
      message += a.profileExists ? ` · ${a.accounts.filter((x) => x.connected).length} accounts connected` : " · profile not created yet";
    } catch (e) { message += ` · couldn't read accounts: ${(e as Error).message}`; }
  }
  await savePublishing({ lastTest: { at: new Date().toISOString(), ok: st.ok, message } });
  back();
}

export async function createProfileAction() {
  await requireRole("admin");
  await publisher().ensureProfile();
  back();
}

/** Opens the provider's sign-in page for one platform (or all). The link is single-use and expires in 48 h. */
export async function connectAction(form: FormData) {
  await requireRole("admin");
  const pl = String(form.get("platform") ?? "");
  const platforms = (PLATFORMS as readonly string[]).includes(pl) ? [pl as Platform] : undefined;
  await publisher().ensureProfile();
  const url = await publisher().connectUrl({ platforms, returnTo: `${appUrl()}/settings/accounts` });
  redirect(url);
}

export async function disconnectAction(form: FormData) {
  await requireRole("admin");
  const pl = String(form.get("platform") ?? "") as Platform;
  if (!(PLATFORMS as readonly string[]).includes(pl)) return;
  await publisher().disconnect(pl);
  back();
}

export async function savePagesAction(form: FormData) {
  await requireRole("admin");
  const [fbId, fbName] = String(form.get("facebook") ?? "").split("|");
  const [liId, liName] = String(form.get("linkedin") ?? "").split("|");
  await savePublishing({
    ...(fbId ? { facebookPageId: fbId, facebookPageName: fbName } : {}),
    ...(liId ? { linkedinPageId: liId, linkedinPageName: liName } : {}),
  });
  back();
}
