"use client";
import { Check, Eye, EyeOff, Loader2, Mail } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";

import { safeNext } from "@/lib/safeNext";

import { LiveLedger } from "./LiveLedger";
import { Logo } from "./Logo";
import { buttonClass } from "./ui/Button";

const MIN = 8;
const JOURNEY = [
  { title: "Create your account", body: "An email and a password." },
  { title: "Pick your treat", body: "Zobo, suya, jollof or your own." },
  { title: "Claim your link", body: "show-me-love/@you" },
  { title: "Share it", body: "Treats arrive in USDT." },
];

const INITIAL_ERRORS: Record<string, string> = {
  link: "That sign-in link has expired or was already used. Enter your email and send a new one.",
  google: "Couldn't sign in with Google. Please try again.",
  google_cancelled: "Google sign-in was cancelled.",
  google_state: "Your Google sign-in session expired. Please try again.",
  google_unconfigured: "Google sign-in isn't configured yet. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env.local.",
};

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z" />
      <path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z" />
      <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z" />
    </svg>
  );
}

export function AuthForm({ mode, googleEnabled = false }: { mode: "login" | "signup"; googleEnabled?: boolean }) {
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const initialErr = INITIAL_ERRORS[params.get("error") ?? ""];
  const [msg, setMsg] = useState<{ text: string; error: boolean } | null>(
    initialErr ? { text: initialErr, error: true } : null,
  );
  const [busy, setBusy] = useState<"form" | "magic" | null>(null);
  const signup = mode === "signup";
  const claiming = params.get("username");
  const qs = new URLSearchParams();
  for (const k of ["treat", "username", "next"]) if (params.get(k)) qs.set(k, params.get(k)!);
  const q = qs.toString() ? `?${qs}` : "";
  const googleQs = new URLSearchParams(qs);
  googleQs.set("mode", mode);
  const googleHref = `/api/auth/google?${googleQs}`;
  const longEnough = password.length >= MIN;

  async function post(path: string, body: object, kind: "form" | "magic") {
    setBusy(kind);
    setMsg(null);
    const res = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    const data = await res?.json().catch(() => ({}));
    setBusy(null);
    return { ok: !!res?.ok, data: data ?? {} };
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const { ok, data } = await post(`/api/auth/${mode}`, { email, password }, "form");
    if (!ok) return setMsg({ text: data.error ?? "Couldn't reach the server. Check your connection and try again.", error: true });
    router.push(signup ? `/onboarding${q}` : safeNext(params.get("next")) ?? "/dashboard");
    router.refresh();
  }

  async function magic() {
    const { ok, data } = await post("/api/auth/magic", { email, next: params.get("next") }, "magic");
    if (!ok) return setMsg({ text: data.error ?? "Couldn't send the link. Try again.", error: true });
    setMsg({ text: data.devLink ? `Dev link: ${data.devLink}` : `If ${email} has an account, a sign-in link is on its way. It works once, for 15 minutes.`, error: false });
  }

  const input = "w-full rounded-xl border border-line bg-surface-2 px-3.5 py-2.5 text-fg placeholder:text-muted/70 transition-colors duration-150 focus:border-accent focus:outline-none";

  return (
    <main className="theme-paper grid min-h-screen bg-canvas text-fg lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      <section className="flex flex-col px-5 py-6 sm:px-10">
        <Logo />
        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-10">
          <h1 className="font-display text-[clamp(2.2rem,4vw,3rem)] font-extrabold leading-[0.98] tracking-[-0.045em]">{signup ? "Create your account" : "Log in"}</h1>
          <p className="mt-2 text-muted">
            {signup ? "Free to start. Your page is live in about a minute." : "Pick up where you left off: your page, your treats, your balance."}
          </p>
          {signup && claiming && (
            <p className="mt-4 inline-flex w-fit items-center gap-2 rounded-full border border-accent/50 bg-accent/10 px-3 py-1 text-sm">
              <Check size={14} className="text-accent" aria-hidden />Saving <span className="data">@{claiming}</span> for you
            </p>
          )}

          {googleEnabled && (
            <div className="mt-7">
              <a href={googleHref} className={buttonClass("ghost", "w-full py-2.5 text-base")}>
                <GoogleMark />
                Continue with Google
              </a>
              <div className="mt-5 flex items-center gap-3 text-sm text-muted" aria-hidden>
                <span className="h-px flex-1 bg-line" />or with email<span className="h-px flex-1 bg-line" />
              </div>
            </div>
          )}

          <form onSubmit={submit} className={googleEnabled ? "mt-5 space-y-4" : "mt-7 space-y-4"} noValidate={false}>
            <div>
              <label htmlFor="auth-email" className="text-sm font-semibold">Email</label>
              <input id="auth-email" className={`${input} mt-1.5`} type="email" required autoComplete="email" inputMode="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div>
              <div className="flex items-baseline justify-between">
                <label htmlFor="auth-password" className="text-sm font-semibold">Password</label>
                {!signup && <button type="button" onClick={magic} disabled={!!busy || !email} className="text-sm text-muted underline hover:text-fg disabled:no-underline disabled:opacity-60">Forgot it?</button>}
              </div>
              <div className="relative mt-1.5">
                <input id="auth-password" className={`${input} pr-11`} type={show ? "text" : "password"} required minLength={signup ? MIN : undefined} autoComplete={signup ? "new-password" : "current-password"}
                  aria-describedby={signup ? "pw-hint" : undefined} value={password} onChange={(e) => setPassword(e.target.value)} />
                <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? "Hide password" : "Show password"} aria-pressed={show}
                  className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-xl text-muted hover:text-fg">
                  {show ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
                </button>
              </div>
              {signup && (
                <p id="pw-hint" className={`mt-1.5 flex items-center gap-1.5 text-sm transition-colors duration-150 ${longEnough ? "text-accent" : "text-muted"}`}>
                  <Check size={14} aria-hidden className={longEnough ? "opacity-100" : "opacity-40"} />At least {MIN} characters
                </p>
              )}
            </div>
            <button disabled={!!busy} className={buttonClass("primary", "w-full py-2.5 text-base")}>
              {busy === "form" && <Loader2 size={18} className="motion-safe:animate-spin" aria-hidden />}
              {signup ? "Create account" : "Log in"}
            </button>
          </form>

          <div className="my-5 flex items-center gap-3 text-sm text-muted" aria-hidden><span className="h-px flex-1 bg-line" />or<span className="h-px flex-1 bg-line" /></div>
          <button type="button" disabled={!!busy || !email} onClick={magic} className={buttonClass("ghost", "w-full")}>
            {busy === "magic" ? <Loader2 size={16} className="motion-safe:animate-spin" aria-hidden /> : <Mail size={16} aria-hidden />}
            Email me a sign-in link
          </button>
          {!email && <p className="mt-1.5 text-center text-xs text-muted">Enter your email above first.</p>}

          {msg && <p role={msg.error ? "alert" : "status"} className={`mt-4 break-words rounded-xl border px-3 py-2 text-sm ${msg.error ? "border-danger/40 bg-danger/10 text-danger" : "border-line bg-surface text-fg"}`}>{msg.text}</p>}

          <p className="mt-8 text-sm text-muted">
            {signup
              ? <>Already have an account? <Link className="font-semibold text-fg underline" href={`/login${q}`}>Log in</Link></>
              : <>New to show-me-love? <Link className="font-semibold text-fg underline" href={`/signup${q}`}>Create an account</Link></>}
          </p>
          {signup && <p className="mt-3 text-xs text-muted">By creating an account you agree to the <Link href="/legal#terms" className="underline">terms</Link> and <Link href="/legal#privacy" className="underline">privacy notice</Link>.</p>}
        </div>
      </section>

      <aside className="relative hidden overflow-hidden border-l border-line bg-surface-2/60 lg:flex lg:flex-col lg:justify-center lg:px-14">
        <div className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-love/15 blur-3xl" aria-hidden />
        <div className="pointer-events-none absolute -bottom-32 left-0 h-96 w-96 rounded-full bg-mint/15 blur-3xl" aria-hidden />
        {signup ? (
          <div className="relative max-w-md">
            <h2 className="font-display text-3xl font-semibold tracking-tight">Four steps to your first treat</h2>
            <ol className="mt-8">
              {JOURNEY.map((s, i) => (
                <li key={s.title} className="relative flex gap-4 pb-7 last:pb-0">
                  {i < JOURNEY.length - 1 && <span className="absolute left-[15px] top-9 h-[calc(100%-2.25rem)] w-px bg-line" aria-hidden />}
                  <span className={`data flex h-8 w-8 shrink-0 items-center justify-center rounded-full border text-sm ${i === 0 ? "border-accent bg-accent text-on-accent" : "border-line bg-canvas text-muted"}`}>{i + 1}</span>
                  <div className="pt-1">
                    <p className={`font-semibold ${i === 0 ? "text-fg" : "text-fg/80"}`}>{s.title}{i === 0 && <span className="ml-2 text-sm font-normal text-accent">You are here</span>}</p>
                    <p className={`mt-0.5 text-sm text-muted ${i === 2 ? "data" : ""}`}>{i === 2 && claiming ? `show-me-love/@${claiming}` : s.body}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        ) : (
          <div className="relative w-full max-w-lg">
            <h2 className="mb-6 font-display text-3xl font-semibold tracking-tight">Treats keep settling while you&apos;re away</h2>
            <LiveLedger />
          </div>
        )}
      </aside>
    </main>
  );
}
