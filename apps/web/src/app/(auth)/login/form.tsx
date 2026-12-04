"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { ApiError, getApiClient } from "@/lib/api/client";
import { Button } from "@sms/ui";
import { Input } from "@sms/ui";

/**
 * Sign in: email + password, then a 6-digit code "emailed" to you.
 * No sign-up link or route exists anywhere — access is invite-only
 * (docs/SPEC.md › Access). Unknown emails get the same error as a
 * wrong password, and too many attempts lock the screen.
 */

export default function LoginForm() {
  const router = useRouter();
  // Read on the client so the page server-renders in full (no Suspense blank).
  const [nextParam, setNextParam] = useState("");
  useEffect(() => {
    setNextParam(new URLSearchParams(window.location.search).get("next") ?? "");
  }, []);
  const [step, setStep] = useState<"credentials" | "code" | "locked">("credentials");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [codeHint, setCodeHint] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [lockSeconds, setLockSeconds] = useState(0);

  useEffect(() => {
    if (lockSeconds <= 0) return;
    const t = setInterval(() => setLockSeconds((s) => (s <= 1 ? (setStep("credentials"), 0) : s - 1)), 1000);
    return () => clearInterval(t);
  }, [lockSeconds]);

  function handleError(e: unknown) {
    if (e instanceof ApiError) {
      setError(e.message);
      if (e.status === 423) {
        const m = e.message.match(/(\d+)s/);
        setLockSeconds(m ? Number(m[1]) : 60);
        setStep("locked");
      }
    } else {
      setError("Something went wrong. Try again.");
    }
  }

  async function submitCredentials(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const { codeHint } = await getApiClient().signIn(email, password);
      setCodeHint(codeHint);
      setStep("code");
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(false);
    }
  }

  async function submitGoogle() {
    setError("");
    setBusy(true);
    try {
      const { codeHint } = await getApiClient().signInWithGoogle(email);
      setCodeHint(codeHint);
      setStep("code");
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(false);
    }
  }

  async function submitCode(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      await getApiClient().verifySignInCode(email, code);
      const next = nextParam;
      router.replace(next && next.startsWith("/") ? next : "/inbox");
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(false);
    }
  }

  async function resendCode() {
    setError("");
    setBusy(true);
    try {
      const { codeHint } = await getApiClient().signIn(email, password);
      setCodeHint(codeHint);
      setCode("");
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="w-full max-w-sm">
      <div className="mb-6 flex flex-col items-center gap-3 text-center">
        <span className="block size-10 rounded-lg bg-electric-blue" />
        <h1 className="text-[17px] font-semibold">
          {step === "code" ? "Check your email" : "Sign in to Team SMS"}
        </h1>
        <p className="text-[13px] text-text-secondary">
          {step === "code"
            ? `We sent a 6-digit code to ${email}. It expires in 10 minutes.`
            : "Private, invite-only team workspace."}
        </p>
      </div>

      <div className="rounded-bubble border border-border-1 bg-panel p-5">
        {step === "credentials" ? (
          <form onSubmit={submitCredentials} className="flex flex-col gap-3">
            <label className="flex flex-col gap-1 text-[13px] text-text-secondary">
              Email
              <Input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                autoComplete="username"
              />
            </label>
            <label className="flex flex-col gap-1 text-[13px] text-text-secondary">
              Password
              <Input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Your password"
                autoComplete="current-password"
              />
            </label>
            {error ? <p className="text-[12px] text-error">{error}</p> : null}
            <Button variant="primary" type="submit" disabled={busy}>
              {busy ? "Checking…" : "Continue"}
            </Button>
            <div className="my-1 flex items-center gap-3 text-[11px] text-text-muted">
              <span className="h-px flex-1 bg-border-1" />
              or
              <span className="h-px flex-1 bg-border-1" />
            </div>
            <Button variant="secondary" onClick={submitGoogle} disabled={busy}>
              <span className="font-semibold text-[13px]">G</span> Continue with Google
            </Button>
          </form>
        ) : step === "code" ? (
          <form onSubmit={submitCode} className="flex flex-col gap-3">
            {codeHint ? (
              <p className="rounded-btn bg-selected-row px-3 py-2 font-mono text-[12px] text-blue-strong">
                Dev mock email — your code is {codeHint}
              </p>
            ) : null}
            <label className="flex flex-col gap-1 text-[13px] text-text-secondary">
              6-digit code
              <Input
                inputMode="numeric"
                pattern="\d{6}"
                maxLength={6}
                required
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                placeholder="123456"
                className="text-center font-mono text-[18px] tracking-[0.5em]"
              />
            </label>
            {error ? <p className="text-[12px] text-error">{error}</p> : null}
            <Button variant="primary" type="submit" disabled={busy || code.length !== 6}>
              {busy ? "Checking…" : "Verify and sign in"}
            </Button>
            <div className="flex items-center justify-between text-[12px]">
              <button
                type="button"
                className="inline-flex items-center gap-1 text-text-secondary hover:text-charcoal"
                onClick={() => {
                  setStep("credentials");
                  setError("");
                }}
              >
                <ArrowLeft size={13} /> Back
              </button>
              <button
                type="button"
                className="text-blue-strong hover:underline"
                onClick={resendCode}
                disabled={busy}
              >
                Resend code
              </button>
            </div>
          </form>
        ) : (
          <div className="flex flex-col items-center gap-3 py-2 text-center">
            <ShieldCheck size={28} strokeWidth={1.7} className="text-warning" />
            <p className="text-[14px] font-medium">Too many attempts</p>
            <p className="text-[13px] text-text-secondary">
              For safety we locked sign-in for a moment.
              {lockSeconds > 0 ? (
                <span className="block pt-2 font-mono text-[13px] text-charcoal">
                  Try again in {lockSeconds}s
                </span>
              ) : null}
            </p>
            <Button
              variant="secondary"
              onClick={() => {
                setStep("credentials");
                setError("");
              }}
              disabled={lockSeconds > 0}
            >
              Back to sign in
            </Button>
          </div>
        )}
      </div>

      <p className="mt-4 text-center text-[12px] text-text-muted">
        No account? Access is invite-only — an Owner or Admin adds every person.
      </p>
    </div>
  );
}
