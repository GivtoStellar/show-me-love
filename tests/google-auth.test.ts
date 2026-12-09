import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { AuthError, signInWithGoogle, signUp } from "@/lib/auth";
import {
  buildGoogleAuthorizeUrl,
  generatePkce,
  GOOGLE_OAUTH_COOKIE,
  signGoogleState,
  verifyGoogleState,
} from "@/lib/googleAuth";
import { startTestDb } from "@/lib/testing";

const cookieMap = new Map<string, string>();
const setSessionMock = vi.fn();

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (cookieMap.has(name) ? { name, value: cookieMap.get(name)! } : undefined),
    delete: (name: string) => cookieMap.delete(name),
  }),
}));

vi.mock("@/lib/session", async (orig) => ({
  ...(await orig<typeof import("@/lib/session")>()),
  setSessionCookie: (...args: unknown[]) => setSessionMock(...args),
}));

vi.mock("@/lib/googleAuth", async (orig) => {
  const actual = await orig<typeof import("@/lib/googleAuth")>();
  return {
    ...actual,
    exchangeGoogleCode: vi.fn().mockResolvedValue({ idToken: "fake-id-token" }),
    verifyGoogleIdToken: vi.fn(),
  };
});

import * as googleAuth from "@/lib/googleAuth";
import { GET as googleStart } from "../src/app/api/auth/google/route";
import { GET as googleCallback } from "../src/app/api/auth/google/callback/route";

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  vi.stubEnv("SESSION_SECRET", "x".repeat(40));
  vi.stubEnv("PUBLIC_APP_URL", "http://localhost:3000");
  vi.stubEnv("ADMIN_EMAILS", "admin@google.test");
  t = await startTestDb();
});

beforeEach(() => {
  cookieMap.clear();
  setSessionMock.mockReset();
  vi.stubEnv("GOOGLE_CLIENT_ID", "test-client-id.apps.googleusercontent.com");
  vi.stubEnv("GOOGLE_CLIENT_SECRET", "test-client-secret");
});

afterAll(async () => {
  await t.stop();
});

test("PKCE and signed state JWT round-trip", async () => {
  const pkce = generatePkce();
  expect(pkce.state.length).toBeGreaterThan(20);
  expect(pkce.codeVerifier.length).toBeGreaterThan(30);
  expect(pkce.codeChallenge).not.toBe(pkce.codeVerifier);

  const token = await signGoogleState({
    state: pkce.state,
    codeVerifier: pkce.codeVerifier,
    mode: "signup",
    username: "ada",
    treat: "zobo",
  });
  const decoded = await verifyGoogleState(token);
  expect(decoded).toEqual({
    state: pkce.state,
    codeVerifier: pkce.codeVerifier,
    mode: "signup",
    next: undefined,
    username: "ada",
    treat: "zobo",
  });
  expect(await verifyGoogleState("not-a-jwt")).toBeNull();

  const url = new URL(
    buildGoogleAuthorizeUrl({
      clientId: "cid",
      redirectUri: "http://localhost:3000/api/auth/google/callback",
      state: pkce.state,
      codeChallenge: pkce.codeChallenge,
    }),
  );
  expect(url.origin).toBe("https://accounts.google.com");
  expect(url.searchParams.get("code_challenge_method")).toBe("S256");
  expect(url.searchParams.get("scope")).toBe("openid email profile");
});

test("signInWithGoogle creates user, links existing email, and rejects unverified or conflicting accounts", async () => {
  const first = await signInWithGoogle({ sub: "google-sub-1", email: "Ada@Example.com", emailVerified: true });
  expect(first.isNew).toBe(true);

  const second = await signInWithGoogle({ sub: "google-sub-1", email: "ada@example.com", emailVerified: true });
  expect(second.id).toBe(first.id);
  expect(second.isNew).toBe(false);

  // Links an existing email/password account when email is verified
  const existing = await signUp("existing@example.com", "password123");
  const linked = await signInWithGoogle({ sub: "google-sub-2", email: "existing@example.com", emailVerified: true });
  expect(linked.id).toBe(existing.id);
  expect(linked.isNew).toBe(false);

  // Rejects a different Google sub trying to claim an already-linked email
  await expect(
    signInWithGoogle({ sub: "google-sub-other", email: "existing@example.com", emailVerified: true }),
  ).rejects.toThrow(AuthError);

  // Rejects unverified email
  await expect(
    signInWithGoogle({ sub: "google-sub-unverified", email: "u@example.com", emailVerified: false }),
  ).rejects.toThrow(AuthError);
});

test("GET /api/auth/google redirects to Google when configured, or back with error when unconfigured", async () => {
  vi.stubEnv("GOOGLE_CLIENT_ID", "");
  vi.stubEnv("GOOGLE_CLIENT_SECRET", "");
  const unconf = await googleStart(new Request("http://localhost:3000/api/auth/google?mode=signup&username=ada"));
  expect(unconf.status).toBe(302);
  expect(unconf.headers.get("location")).toBe("http://localhost:3000/signup?error=google_unconfigured&username=ada");

  vi.stubEnv("GOOGLE_CLIENT_ID", "cid-123");
  vi.stubEnv("GOOGLE_CLIENT_SECRET", "secret-123");
  const res = await googleStart(new Request("http://localhost:3000/api/auth/google?mode=signup&username=ada"));
  expect(res.status).toBe(302);
  const loc = new URL(res.headers.get("location")!);
  expect(loc.origin).toBe("https://accounts.google.com");
  expect(loc.searchParams.get("client_id")).toBe("cid-123");
  expect(res.headers.get("set-cookie")).toContain(`${GOOGLE_OAUTH_COOKIE}=`);
});

test("GET /api/auth/google/callback validates state, creates user, grants admin if listed, and preserves onboarding params", async () => {
  const token = await signGoogleState({
    state: "state-abc",
    codeVerifier: "verifier-xyz",
    mode: "signup",
    username: "kemi",
    treat: "zobo",
  });
  cookieMap.set(GOOGLE_OAUTH_COOKIE, token);

  // Mismatched state is rejected
  const bad = await googleCallback(new Request("http://localhost:3000/api/auth/google/callback?code=c1&state=wrong"));
  expect(bad.status).toBe(303);
  expect(bad.headers.get("location")).toContain("/signup?error=google_state");

  // Valid callback signs in, grants admin for ADMIN_EMAILS, and forwards to onboarding with username/treat
  vi.mocked(googleAuth.verifyGoogleIdToken).mockResolvedValueOnce({
    sub: "google-admin-sub",
    email: "admin@google.test",
    emailVerified: true,
  });

  const ok = await googleCallback(new Request("http://localhost:3000/api/auth/google/callback?code=c1&state=state-abc"));
  expect(ok.status).toBe(303);
  expect(ok.headers.get("location")).toBe("http://localhost:3000/onboarding?username=kemi&treat=zobo");
  expect(setSessionMock).toHaveBeenCalledTimes(1);

  const [u] = await t.sql`select role, google_sub from users where email = 'admin@google.test'`;
  expect(u.role).toBe("admin");
  expect(u.google_sub).toBe("google-admin-sub");
});
