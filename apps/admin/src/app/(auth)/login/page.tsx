"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ShieldX } from "lucide-react";
import { ApiError, getApiClient } from "@sms/mock";
import { Button } from "@sms/ui";
import { Input } from "@sms/ui";

/** Admin sign-in: same accounts as the team app. Only Owner and Admin get in;
 *  an Agent sees "not authorised". No link from the team app's login page. */
export default function AdminLoginPage() {
  const router = useRouter();
  const [step, setStep] = useState<"credentials" | "code" | "denied">("credentials");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [codeHint, setCodeHint] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    // Already signed in as Owner/Admin? Straight in.
    getApiClient()
      .getMe()
      .then((me) => {
        if (me && (me.role === "OWNER" || me.role === "ADMIN")) router.replace("/dashboard");
      })
      .catch(() => {});
  }, [router]);

  async function afterVerify() {
    const me = await getApiClient().getMe();
    if (me && (me.role === "OWNER" || me.role === "ADMIN")) {
      router.replace("/dashboard");
    } else {
      setStep("denied");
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
      setError(err instanceof ApiError ? err.message : "Something went wrong.");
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
      await afterVerify();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  if (step === "denied") {
    return (
      <div className="w-full max-w-sm rounded-bubble border border-border-1 bg-panel p-6 text-center">
        <ShieldX size={28} strokeWidth={1.7} className="mx-auto mb-2 text-error" />
        <h1 className="text-[15px] font-semibold">Not authorised</h1>
        <p className="mt-1 text-[13px] text-text-secondary">
          The admin panel is only for the Owner and Admins. Your account can sign in to the team app.
        </p>
        <Button variant="secondary" size="sm" className="mt-4" onClick={() => { setStep("credentials"); setPassword(""); }}>
          Back
        </Button>
      </div>
    );
  }

  return (
    <div className="w-full max-w-sm">
      <div className="mb-6 flex flex-col items-center gap-3 text-center">
        <span className="block size-10 rounded-lg bg-electric-blue" />
        <h1 className="text-[17px] font-semibold">Admin panel</h1>
        <p className="text-[13px] text-text-secondary">Owner and Admin access only.</p>
      </div>

      <div className="rounded-bubble border border-border-1 bg-panel p-5">
        {step === "credentials" ? (
          <form onSubmit={submitCredentials} className="flex flex-col gap-3">
            <label className="flex flex-col gap-1 text-[13px] text-text-secondary">
              Email
              <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" autoComplete="username" />
            </label>
            <label className="flex flex-col gap-1 text-[13px] text-text-secondary">
              Password
              <Input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Your password" autoComplete="current-password" />
            </label>
            {error ? <p className="text-[12px] text-error">{error}</p> : null}
            <Button variant="primary" type="submit" disabled={busy}>
              {busy ? "Checking…" : "Continue"}
            </Button>
          </form>
        ) : (
          <form onSubmit={submitCode} className="flex flex-col gap-3">
            {codeHint ? (
              <p className="rounded-btn bg-selected-row px-3 py-2 font-mono text-[12px] text-blue-strong">
                Dev mock email — your code is {codeHint}
              </p>
            ) : null}
            <label className="flex flex-col gap-1 text-[13px] text-text-secondary">
              6-digit code
              <Input inputMode="numeric" pattern="\d{6}" maxLength={6} required value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} placeholder="123456" className="text-center font-mono text-[18px] tracking-[0.5em]" />
            </label>
            {error ? <p className="text-[12px] text-error">{error}</p> : null}
            <Button variant="primary" type="submit" disabled={busy || code.length !== 6}>
              {busy ? "Checking…" : "Verify and continue"}
            </Button>
          </form>
        )}
      </div>
      <p className="mt-4 text-center text-[12px] text-text-muted">Invite-only workspace administration.</p>
    </div>
  );
}
