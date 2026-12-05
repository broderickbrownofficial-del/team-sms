"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Check, Eye, EyeOff, TriangleAlert } from "lucide-react";
import { ApiError, getClient } from "@/lib/api/client";
import { useMotionPrefs } from "@sms/ui";

type Mode = "signin" | "invite";

const GRADIENT = "linear-gradient(135deg, #090D14 0%, #171F2B 45%, #1687FF 130%)";

/** Underline-style input: the rule animates to electric blue on focus. */
function UnderlineInput({
  label,
  type = "text",
  value,
  onChange,
  placeholder,
  readOnly = false,
  autoComplete,
  icon,
}: {
  label: string;
  type?: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  readOnly?: boolean;
  autoComplete?: string;
  icon?: React.ReactNode;
}) {
  const [focus, setFocus] = useState(false);
  return (
    <label className="relative block">
      <span className="mb-1 block text-[11px] font-medium tracking-[0.14em] text-text-muted uppercase">{label}</span>
      <span className="relative flex items-center">
        <input
          type={type}
          value={value}
          readOnly={readOnly}
          placeholder={placeholder}
          autoComplete={autoComplete}
          onChange={(e) => onChange(e.target.value)}
          onFocus={() => setFocus(true)}
          onBlur={() => setFocus(false)}
          className="peer w-full border-b border-border-3 bg-transparent py-2 pr-8 text-[14px] text-charcoal outline-none transition-colors placeholder:text-text-muted/70 focus:border-transparent"
        />
        {icon ? <span className="absolute right-1 text-text-muted">{icon}</span> : null}
        <span
          aria-hidden
          className={`absolute bottom-0 left-0 h-[2px] w-full origin-left bg-electric-blue transition-transform duration-300 ${
            focus ? "scale-x-100" : "scale-x-0"
          }`}
        />
      </span>
    </label>
  );
}

export function SplitAuthCard({ initialMode = "signin", initialToken = "" }: { initialMode?: Mode; initialToken?: string }) {
  const router = useRouter();
  const { reduced } = useMotionPrefs();
  const osReduced = useReducedMotion() ?? false;
  const animate = !(reduced || osReduced);

  const [mode, setMode] = useState<Mode>(initialMode);
  const [step, setStep] = useState<"creds" | "code" | "locked">("creds");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [code, setCode] = useState("");
  const [codeHint, setCodeHint] = useState("");
  const [error, setError] = useState("");
  const [shake, setShake] = useState(0);
  const [busy, setBusy] = useState(false);
  const [lockSeconds, setLockSeconds] = useState(0);

  // invite mode
  const [token, setToken] = useState(initialToken);
  const [invite, setInvite] = useState<{ email: string; role: string } | null>(null);
  const [name, setName] = useState("");
  const [joinPassword, setJoinPassword] = useState("");
  const [joined, setJoined] = useState(false);

  useEffect(() => {
    // An invite token from the link prefills the accept-invite state.
    if (mode !== "invite" || joined) return;
    const t = initialToken || token;
    if (!t) return;
    getClient("auth")
      .getInviteByToken(t)
      .then((r) => {
        if (r) setInvite(r);
        else setError("That invite link is not valid any more.");
      })
      .catch(() => setError("Could not read the invite."));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, initialToken, joined]);

  useEffect(() => {
    if (lockSeconds <= 0) return;
    const t = setInterval(() => setLockSeconds((s) => (s <= 1 ? (setStep("creds"), 0) : s - 1)), 1000);
    return () => clearInterval(t);
  }, [lockSeconds]);

  function fail(e: unknown) {
    if (e instanceof ApiError) {
      setError(e.message);
      setShake((n) => n + 1);
      if (e.status === 423) {
        const m = e.message.match(/(\d+)s/);
        setLockSeconds(m ? Number(m[1]) : 60);
        setStep("locked");
      }
    } else {
      setError("Something went wrong. Try again.");
      setShake((n) => n + 1);
    }
  }

  async function submitCredentials(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const { codeHint } = await getClient("auth").signIn(email, password);
      setCodeHint(codeHint);
      setStep("code");
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  }

  async function submitGoogle() {
    setError("");
    setBusy(true);
    try {
      const { codeHint } = await getClient("auth").signInWithGoogle(email);
      setCodeHint(codeHint);
      setStep("code");
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  }

  async function submitCode(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      await getClient("auth").verifySignInCode(email, code);
      const next = new URLSearchParams(window.location.search).get("next") ?? "";
      const bp = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
      if (process.env.NEXT_PUBLIC_PREVIEW_PAGES === "1") {
        // Pages mode: one hard navigation to a real prerendered page — done.
        const dest = next.startsWith("/") ? next : "/inbox/";
        console.debug(`[pages] redirect: signed in → ${dest}`);
        window.location.replace(`${bp}${dest}${dest.endsWith("/") ? "" : "/"}`);
        return;
      }
      // The router prefixes the site base automatically.
      router.replace(next.startsWith("/") ? next : "/inbox");
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  }

  async function resendCode() {
    setError("");
    setBusy(true);
    try {
      const { codeHint } = await getClient("auth").signIn(email, password);
      setCodeHint(codeHint);
      setCode("");
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  }

  async function joinTeam(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      await getClient("auth").acceptInvite(token, { password: joinPassword });
      setJoined(true);
      setShake((n) => n + 1);
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  }

  const panelRight = mode === "signin";

  const panelContent = useMemo(
    () =>
      mode === "signin" ? (
        <>
          <span className="inline-block rounded-full border border-white/30 px-2.5 py-0.5 text-[9px] font-medium tracking-[0.18em] text-white/90 uppercase">
            Team access
          </span>
          <h2 className="mt-3 text-[22px] leading-7 font-semibold text-white">
            Welcome <em className="text-blue-soft not-italic italic">back!</em>
          </h2>
          <p className="mt-2 text-[12px] leading-relaxed text-white/70">
            We&apos;re delighted to have you on board. Sign in to pick up right where you left off.
          </p>
        </>
      ) : (
        <>
          <span className="inline-block rounded-full border border-white/30 px-2.5 py-0.5 text-[9px] font-medium tracking-[0.18em] text-white/90 uppercase">
            Official invite
          </span>
          <h2 className="mt-3 text-[22px] leading-7 font-semibold text-white">
            Join <em className="text-blue-soft not-italic italic">the team!</em>
          </h2>
          <p className="mt-2 text-[12px] leading-relaxed text-white/70">
            You&apos;ve been invited to our workspace. Set your password and you&apos;re in — no public sign-up, ever.
          </p>
        </>
      ),
    [mode],
  );

  return (
    <motion.div
      key={shake}
      initial={animate ? { opacity: 0, y: 16 } : false}
      animate={
        animate
          ? { opacity: 1, y: 0, x: shake > 0 ? [0, -10, 10, -5, 5, 0] : 0 }
          : { x: 0 }
      }
      transition={{ duration: 0.3, ease: "easeOut" }}
      className="relative h-[440px] w-full max-w-[760px] overflow-hidden rounded-2xl border border-border-1 bg-panel shadow-[0_18px_50px_-20px_rgba(9,13,20,0.35)] sm:h-[440px]"
    >
      {/* Form side */}
      <div
        className={`absolute inset-y-0 flex w-full items-center px-8 sm:w-[55%] sm:px-10 ${
          panelRight ? "left-0" : "right-0"
        }`}
      >
        <AnimatePresence mode="wait" initial={false}>
          {step === "code" ? (
            <motion.form
              key="code"
              initial={animate ? { opacity: 0, x: 16 } : false}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -16 }}
              transition={{ duration: 0.2 }}
              onSubmit={submitCode}
              className="w-full"
            >
              <p className="text-[11px] font-medium tracking-[0.18em] text-text-muted uppercase">Member access</p>
              <h1 className="mb-1 mt-1 text-[24px] font-semibold">Check your email</h1>
              <p className="mb-4 text-[12px] text-text-secondary">
                We sent a 6-digit code to {email}. It expires in 10 minutes.
              </p>
              {codeHint ? (
                <p className="mb-3 rounded-btn bg-selected-row px-3 py-1.5 font-mono text-[12px] text-blue-strong">
                  Dev mock email — your code is {codeHint}
                </p>
              ) : null}
              <UnderlineInput label="6-digit code" value={code} onChange={(v) => setCode(v.replace(/\D/g, "").slice(0, 6))} placeholder="123456" />
              {error ? <p className="mt-2 text-[12px] text-error">{error}</p> : null}
              <button
                type="submit"
                disabled={busy || code.length !== 6}
                className="mt-5 h-10 w-full rounded-btn bg-[linear-gradient(135deg,#090D14_0%,#171F2B_45%,#1687FF_130%)] text-[14px] font-medium text-white disabled:opacity-50"
              >
                {busy ? "Checking…" : "Verify and sign in"}
              </button>
              <div className="mt-3 flex items-center justify-between text-[12px]">
                <button
                  type="button"
                  className="text-text-secondary hover:text-charcoal"
                  onClick={() => {
                    setStep("creds");
                    setError("");
                  }}
                >
                  ← Back
                </button>
                <button type="button" className="text-blue-strong hover:underline" onClick={resendCode} disabled={busy}>
                  Resend code
                </button>
              </div>
            </motion.form>
          ) : step === "locked" ? (
            <motion.div key="locked" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="w-full text-center">
              <TriangleAlert className="mx-auto mb-2 text-warning" size={26} />
              <h1 className="text-[18px] font-semibold">Too many attempts</h1>
              <p className="mt-1 text-[13px] text-text-secondary">For safety we locked sign-in for a moment.</p>
              {lockSeconds > 0 ? <p className="mt-2 font-mono text-[13px]">Try again in {lockSeconds}s</p> : null}
              <button
                type="button"
                disabled={lockSeconds > 0}
                onClick={() => {
                  setStep("creds");
                  setError("");
                }}
                className="mt-4 h-9 w-full rounded-btn border border-border-1 text-[13px] font-medium disabled:opacity-50"
              >
                Back to sign in
              </button>
            </motion.div>
          ) : mode === "invite" ? (
            joined ? (
              <motion.div key="joined" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="w-full text-center">
                <Check className="mx-auto mb-2 text-blue-strong" size={28} />
                <h1 className="text-[18px] font-semibold">You are in</h1>
                <p className="mt-1 text-[13px] text-text-secondary">
                  Your account is ready — sign in with {invite?.email ?? email}.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setMode("signin");
                    setStep("creds");
                    setEmail(invite?.email ?? email);
                  }}
                  className="mt-4 h-10 w-full rounded-btn bg-[linear-gradient(135deg,#090D14_0%,#171F2B_45%,#1687FF_130%)] text-[14px] font-medium text-white"
                >
                  Go to sign in
                </button>
              </motion.div>
            ) : invite ? (
              <motion.form key="joinform" initial={{ opacity: 0 }} animate={{ opacity: 1 }} onSubmit={joinTeam} className="w-full">
                <p className="text-[11px] font-medium tracking-[0.18em] text-text-muted uppercase">Official invite</p>
                <h1 className="mb-1 mt-1 text-[24px] font-semibold">Join team</h1>
                <p className="mb-4 text-[12px] text-text-secondary">
                  Invited as <span className="font-mono">{invite.email}</span>
                </p>
                <div className="flex flex-col gap-3">
                  <UnderlineInput label="Your name" value={name} onChange={setName} placeholder="Ava Carter" />
                  <UnderlineInput label="Email" value={invite.email} onChange={() => {}} readOnly />
                  <UnderlineInput
                    label="Password"
                    type={showPw ? "text" : "password"}
                    value={joinPassword}
                    onChange={setJoinPassword}
                    placeholder="At least 8 characters"
                    autoComplete="new-password"
                    icon={
                      <button type="button" aria-label={showPw ? "Hide password" : "Show password"} onClick={() => setShowPw((v) => !v)} className="p-0.5">
                        {showPw ? <EyeOff size={14} /> : <Eye size={14} />}
                      </button>
                    }
                  />
                </div>
                {error ? <p className="mt-2 text-[12px] text-error">{error}</p> : null}
                <button
                  type="submit"
                  disabled={busy || joinPassword.length < 8}
                  className="mt-5 h-10 w-full rounded-btn bg-[linear-gradient(135deg,#090D14_0%,#171F2B_45%,#1687FF_130%)] text-[14px] font-medium text-white disabled:opacity-50"
                >
                  {busy ? "Creating account…" : "Join team"}
                </button>
                <p className="mt-3 text-center text-[12px]">
                  <button type="button" className="text-blue-strong hover:underline" onClick={() => { setMode("signin"); setError(""); }}>
                    Back to sign in
                  </button>
                </p>
              </motion.form>
            ) : (
              <motion.form
                key="token"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                onSubmit={(e) => {
                  e.preventDefault();
                  const t = token.trim().split("/").pop() ?? "";
                  getClient("auth")
                    .getInviteByToken(t)
                    .then((r) => {
                      if (r) {
                        setInvite(r);
                        setToken(t);
                      } else fail(new ApiError(404, "That invite link is not valid any more."));
                    })
                    .catch(fail);
                }}
                className="w-full"
              >
                <p className="text-[11px] font-medium tracking-[0.18em] text-text-muted uppercase">Official invite</p>
                <h1 className="mb-1 mt-1 text-[24px] font-semibold">Have an invite?</h1>
                <p className="mb-4 text-[12px] text-text-secondary">
                  Paste the invite link (or token) an Owner or Admin sent you. Accounts exist by invitation only.
                </p>
                <UnderlineInput label="Invite link or token" value={token} onChange={setToken} placeholder="tok-xxxx or https://…/accept-invite?token=…" />
                {error ? <p className="mt-2 text-[12px] text-error">{error}</p> : null}
                <button
                  type="submit"
                  disabled={busy || !token.trim()}
                  className="mt-5 h-10 w-full rounded-btn bg-[linear-gradient(135deg,#090D14_0%,#171F2B_45%,#1687FF_130%)] text-[14px] font-medium text-white disabled:opacity-50"
                >
                  Open invite
                </button>
                <p className="mt-3 text-center text-[12px]">
                  <button type="button" className="text-blue-strong hover:underline" onClick={() => { setMode("signin"); setError(""); }}>
                    Back to sign in
                  </button>
                </p>
              </motion.form>
            )
          ) : (
            <motion.form key="creds" initial={{ opacity: 0 }} animate={{ opacity: 1 }} onSubmit={submitCredentials} className="w-full">
              <p className="text-[11px] font-medium tracking-[0.18em] text-text-muted uppercase">Member access</p>
              <h1 className="mb-4 mt-1 text-[24px] font-semibold">Sign in</h1>
              <div className="flex flex-col gap-4">
                <UnderlineInput label="Email" type="email" value={email} onChange={setEmail} placeholder="you@example.com" autoComplete="username" />
                <UnderlineInput
                  label="Password"
                  type={showPw ? "text" : "password"}
                  value={password}
                  onChange={setPassword}
                  placeholder="Your password"
                  autoComplete="current-password"
                  icon={
                    <button type="button" aria-label={showPw ? "Hide password" : "Show password"} onClick={() => setShowPw((v) => !v)} className="p-0.5">
                      {showPw ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                  }
                />
              </div>
              {error ? <p className="mt-2 text-[12px] text-error">{error}</p> : null}
              <button
                type="submit"
                disabled={busy}
                className="mt-5 h-10 w-full rounded-btn bg-[linear-gradient(135deg,#090D14_0%,#171F2B_45%,#1687FF_130%)] text-[14px] font-medium text-white transition-transform disabled:opacity-50 active:scale-[0.97]"
              >
                {busy ? "Checking…" : "Sign in"}
              </button>
              <button
                type="button"
                onClick={submitGoogle}
                disabled={busy}
                className="mt-2.5 h-10 w-full rounded-btn border border-border-1 bg-panel text-[14px] font-medium text-charcoal transition-transform disabled:opacity-50 active:scale-[0.97]"
              >
                <span className="mr-1.5 font-semibold text-[13px]">G</span> Continue with Google
              </button>
              <p className="mt-3 text-center text-[12px]">
                <button type="button" className="text-blue-strong hover:underline" onClick={() => { setMode("invite"); setError(""); }}>
                  Have an invite?
                </button>
              </p>
            </motion.form>
          )}
        </AnimatePresence>
      </div>

      {/* Gradient panel — slides across the diagonal on mode switch (desktop) */}
      <motion.div
        aria-hidden
        className="pointer-events-none absolute inset-y-[-24px] hidden w-[54%] sm:block"
        initial={false}
        animate={panelRight ? { x: "88.5%", skewX: 0 } : { x: "-4%", skewX: 0 }}
        transition={animate ? { duration: 0.6, ease: [0.65, 0, 0.35, 1] } : { duration: 0 }}
      >
        <div
          className="h-full w-full shadow-[0_10px_40px_-12px_rgba(9,13,20,0.5)]"
          style={{
            background: GRADIENT,
            clipPath: "polygon(28% 0, 100% 0, 72% 100%, 0 100%)",
          }}
        />
      </motion.div>
      <motion.div
        aria-hidden
        className="pointer-events-none absolute inset-y-0 hidden w-[54%] sm:block"
        initial={false}
        animate={panelRight ? { x: "88.5%" } : { x: "-4%" }}
        transition={animate ? { duration: 0.6, ease: [0.65, 0, 0.35, 1] } : { duration: 0 }}
      >
        <AnimatePresence mode="wait">
          <motion.div
            key={mode}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3 }}
            className={`absolute top-1/2 w-44 -translate-y-1/2 ${panelRight ? "right-[14%]" : "left-[34%]"}`}
          >
            {panelContent}
          </motion.div>
        </AnimatePresence>
      </motion.div>
    </motion.div>
  );
}
