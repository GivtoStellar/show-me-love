/** Google OAuth 2.0 + OIDC (PKCE + JWKS ID-token verification), zero extra dependencies. */
import { createHash, randomBytes } from "node:crypto";
import { createRemoteJWKSet, jwtVerify, SignJWT } from "jose";
import { secret } from "./session";

export const GOOGLE_OAUTH_COOKIE = "sml_google_oauth";
const STATE_MAX_AGE_S = 60 * 10; // 10 minutes
const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_JWKS = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));

export type GoogleConfig = { clientId: string; clientSecret: string };

export type GoogleOAuthState = {
  state: string;
  codeVerifier: string;
  mode: "login" | "signup";
  next?: string;
  username?: string;
  treat?: string;
};

export type GoogleProfile = {
  sub: string;
  email: string;
  emailVerified: boolean;
  name?: string;
  picture?: string;
};

export class GoogleOAuthError extends Error {}

export function googleConfig(): GoogleConfig | null {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret };
}

export function isGoogleConfigured(): boolean {
  return googleConfig() !== null;
}

export function googleRedirectUri(origin: string): string {
  return `${origin.replace(/\/$/, "")}/api/auth/google/callback`;
}

export function generatePkce(): { state: string; codeVerifier: string; codeChallenge: string } {
  const state = randomBytes(24).toString("base64url");
  const codeVerifier = randomBytes(32).toString("base64url");
  const codeChallenge = createHash("sha256").update(codeVerifier).digest("base64url");
  return { state, codeVerifier, codeChallenge };
}

export async function signGoogleState(payload: GoogleOAuthState): Promise<string> {
  return new SignJWT(payload as unknown as Record<string, unknown>)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${STATE_MAX_AGE_S}s`)
    .sign(secret());
}

export async function verifyGoogleState(token: string | undefined): Promise<GoogleOAuthState | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret(), { algorithms: ["HS256"] });
    if (typeof payload.state !== "string" || typeof payload.codeVerifier !== "string") return null;
    return {
      state: payload.state,
      codeVerifier: payload.codeVerifier,
      mode: payload.mode === "signup" ? "signup" : "login",
      next: typeof payload.next === "string" ? payload.next : undefined,
      username: typeof payload.username === "string" ? payload.username : undefined,
      treat: typeof payload.treat === "string" ? payload.treat : undefined,
    };
  } catch {
    return null;
  }
}

export function buildGoogleAuthorizeUrl(args: {
  clientId: string;
  redirectUri: string;
  state: string;
  codeChallenge: string;
}): string {
  const u = new URL(GOOGLE_AUTH_URL);
  u.searchParams.set("client_id", args.clientId);
  u.searchParams.set("redirect_uri", args.redirectUri);
  u.searchParams.set("response_type", "code");
  u.searchParams.set("scope", "openid email profile");
  u.searchParams.set("state", args.state);
  u.searchParams.set("code_challenge", args.codeChallenge);
  u.searchParams.set("code_challenge_method", "S256");
  u.searchParams.set("prompt", "select_account");
  return u.toString();
}

export async function exchangeGoogleCode(args: {
  code: string;
  codeVerifier: string;
  redirectUri: string;
  clientId: string;
  clientSecret: string;
}): Promise<{ idToken: string }> {
  const body = new URLSearchParams({
    code: args.code,
    client_id: args.clientId,
    client_secret: args.clientSecret,
    redirect_uri: args.redirectUri,
    grant_type: "authorization_code",
    code_verifier: args.codeVerifier,
  });

  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body,
    cache: "no-store",
  }).catch(() => null);

  if (!res || !res.ok) {
    throw new GoogleOAuthError("Could not complete Google sign-in. Please try again.");
  }
  const data = (await res.json().catch(() => null)) as { id_token?: unknown } | null;
  if (!data || typeof data.id_token !== "string" || !data.id_token) {
    throw new GoogleOAuthError("Google did not return an identity token.");
  }
  return { idToken: data.id_token };
}

export async function verifyGoogleIdToken(idToken: string, clientId: string): Promise<GoogleProfile> {
  try {
    const { payload } = await jwtVerify(idToken, GOOGLE_JWKS, {
      issuer: ["https://accounts.google.com", "accounts.google.com"],
      audience: clientId,
    });
    const sub = typeof payload.sub === "string" ? payload.sub : "";
    const email = typeof payload.email === "string" ? payload.email : "";
    const emailVerified = payload.email_verified === true;
    if (!sub || !email) throw new GoogleOAuthError("Google did not return an email address.");
    return {
      sub,
      email,
      emailVerified,
      name: typeof payload.name === "string" ? payload.name : undefined,
      picture: typeof payload.picture === "string" ? payload.picture : undefined,
    };
  } catch (e) {
    if (e instanceof GoogleOAuthError) throw e;
    throw new GoogleOAuthError("Could not verify your Google sign-in token.");
  }
}

export const GOOGLE_STATE_COOKIE_OPTS = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: STATE_MAX_AGE_S,
};
