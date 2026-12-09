import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { AuthError, grantAdminIfListed, signInWithGoogle } from "@/lib/auth";
import { db } from "@/lib/db";
import {
  exchangeGoogleCode,
  GOOGLE_OAUTH_COOKIE,
  googleConfig,
  googleRedirectUri,
  GoogleOAuthError,
  verifyGoogleIdToken,
  verifyGoogleState,
} from "@/lib/googleAuth";
import { safeNext } from "@/lib/safeNext";
import { setSessionCookie } from "@/lib/session";

const baseOf = (req: Request) => (process.env.PUBLIC_APP_URL || new URL(req.url).origin).replace(/\/$/, "");

function failRedirect(
  base: string,
  code: string,
  state?: { mode?: "login" | "signup"; next?: string; username?: string; treat?: string } | null,
) {
  const back = new URL(`/${state?.mode === "signup" ? "signup" : "login"}`, base);
  back.searchParams.set("error", code);
  if (state?.next && safeNext(state.next)) back.searchParams.set("next", state.next);
  if (state?.username) back.searchParams.set("username", state.username);
  if (state?.treat) back.searchParams.set("treat", state.treat);
  const res = NextResponse.redirect(back, 303);
  res.cookies.delete(GOOGLE_OAUTH_COOKIE);
  return res;
}

export async function GET(req: Request) {
  const base = baseOf(req);
  const q = new URL(req.url).searchParams;
  const cookieStore = await cookies();
  const saved = await verifyGoogleState(cookieStore.get(GOOGLE_OAUTH_COOKIE)?.value);

  if (q.get("error")) {
    return failRedirect(base, q.get("error") === "access_denied" ? "google_cancelled" : "google", saved);
  }

  const code = q.get("code");
  const returnedState = q.get("state");
  if (!saved || !code || !returnedState || returnedState !== saved.state) {
    return failRedirect(base, "google_state", saved);
  }

  const cfg = googleConfig();
  if (!cfg) {
    return failRedirect(base, "google_unconfigured", saved);
  }

  try {
    const { idToken } = await exchangeGoogleCode({
      code,
      codeVerifier: saved.codeVerifier,
      redirectUri: googleRedirectUri(base),
      clientId: cfg.clientId,
      clientSecret: cfg.clientSecret,
    });
    const profile = await verifyGoogleIdToken(idToken, cfg.clientId);
    const { id } = await signInWithGoogle(profile);
    await grantAdminIfListed(id);
    await setSessionCookie(id);

    const [creator] = await db()`select 1 from creators where user_id = ${id}`;
    let dest: URL;
    if (creator) {
      dest = new URL(safeNext(saved.next) ?? "/dashboard", base);
    } else {
      dest = new URL("/onboarding", base);
      if (saved.username) dest.searchParams.set("username", saved.username);
      if (saved.treat) dest.searchParams.set("treat", saved.treat);
      if (saved.next && safeNext(saved.next)) dest.searchParams.set("next", saved.next);
    }

    const res = NextResponse.redirect(dest, 303);
    res.cookies.delete(GOOGLE_OAUTH_COOKIE);
    return res;
  } catch (e) {
    if (e instanceof GoogleOAuthError || e instanceof AuthError) {
      return failRedirect(base, "google", saved);
    }
    throw e;
  }
}
