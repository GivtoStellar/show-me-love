import { NextResponse } from "next/server";
import {
  buildGoogleAuthorizeUrl,
  generatePkce,
  GOOGLE_OAUTH_COOKIE,
  GOOGLE_STATE_COOKIE_OPTS,
  googleConfig,
  googleRedirectUri,
  signGoogleState,
} from "@/lib/googleAuth";
import { safeNext } from "@/lib/safeNext";

const baseOf = (req: Request) => (process.env.PUBLIC_APP_URL || new URL(req.url).origin).replace(/\/$/, "");

const cleanParam = (v: string | null, max = 64) => {
  const s = (v ?? "").trim();
  return s && s.length <= max && !/[\x00-\x1f\x7f]/.test(s) ? s : undefined;
};

export async function GET(req: Request) {
  const base = baseOf(req);
  const q = new URL(req.url).searchParams;
  const mode: "login" | "signup" = q.get("mode") === "signup" ? "signup" : "login";
  const next = safeNext(q.get("next")) ?? undefined;
  const username = cleanParam(q.get("username"), 32);
  const treat = cleanParam(q.get("treat"), 64);

  const cfg = googleConfig();
  if (!cfg) {
    const back = new URL(`/${mode}`, base);
    back.searchParams.set("error", "google_unconfigured");
    if (next) back.searchParams.set("next", next);
    if (username) back.searchParams.set("username", username);
    if (treat) back.searchParams.set("treat", treat);
    return NextResponse.redirect(back, 302);
  }

  const { state, codeVerifier, codeChallenge } = generatePkce();
  const signed = await signGoogleState({ state, codeVerifier, mode, next, username, treat });
  const authUrl = buildGoogleAuthorizeUrl({
    clientId: cfg.clientId,
    redirectUri: googleRedirectUri(base),
    state,
    codeChallenge,
  });

  const res = NextResponse.redirect(authUrl, 302);
  res.cookies.set(GOOGLE_OAUTH_COOKIE, signed, GOOGLE_STATE_COOKIE_OPTS);
  return res;
}
