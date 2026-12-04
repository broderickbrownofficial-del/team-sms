"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, ShieldX } from "lucide-react";
import { ApiError, getApiClient } from "@/lib/api/client";
import { Button } from "@sms/ui";
import { Input } from "@sms/ui";
import { Badge } from "@sms/ui";

/**
 * Accept-invite: opened from the one-time link the Owner/Admin emailed.
 * Set a password or connect Google — the email is already trusted.
 */
export default function AcceptInviteForm() {
  const [token, setToken] = useState("");
  useEffect(() => {
    setToken(new URLSearchParams(window.location.search).get("token") ?? "");
  }, []);
  const [state, setState] = useState<"loading" | "invalid" | "form" | "done">("loading");
  const [invite, setInvite] = useState<{ email: string; role: string } | null>(null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getApiClient()
      .getInviteByToken(token)
      .then((r) => {
        setInvite(r);
        setState(r ? "form" : "invalid");
      })
      .catch(() => setState("invalid"));
  }, [token]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      await getApiClient().acceptInvite(token, { password });
      setState("done");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function connectGoogle() {
    setError("");
    setBusy(true);
    try {
      // Mock: connecting Google stands in for setting a password.
      await getApiClient().acceptInvite(token, { password: "google-linked-account" });
      setState("done");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  }

  if (state === "loading") return null;

  if (state === "invalid") {
    return (
      <div className="w-full max-w-sm rounded-bubble border border-border-1 bg-panel p-6 text-center">
        <ShieldX size={28} strokeWidth={1.7} className="mx-auto mb-2 text-error" />
        <h1 className="text-[15px] font-semibold">This invite link is not valid any more</h1>
        <p className="mt-1 text-[13px] text-text-secondary">
          Links expire after 48 hours. Ask an Owner or Admin to send a new one.
        </p>
        <Link href="/login" className="mt-4 inline-block text-[13px] text-blue-strong hover:underline">
          Go to sign in
        </Link>
      </div>
    );
  }

  if (state === "done") {
    return (
      <div className="w-full max-w-sm rounded-bubble border border-border-1 bg-panel p-6 text-center">
        <CheckCircle2 size={28} strokeWidth={1.7} className="mx-auto mb-2 text-blue-strong" />
        <h1 className="text-[15px] font-semibold">You are in</h1>
        <p className="mt-1 text-[13px] text-text-secondary">
          Your account is ready. Sign in with {invite?.email} — every sign-in asks for a 6-digit
          code from your email.
        </p>
        <Link href="/login" className="mt-4 inline-block text-[13px] text-blue-strong hover:underline">
          Go to sign in
        </Link>
      </div>
    );
  }

  return (
    <div className="w-full max-w-sm">
      <div className="mb-6 flex flex-col items-center gap-3 text-center">
        <span className="block size-10 rounded-lg bg-electric-blue" />
        <h1 className="text-[17px] font-semibold">Join Team SMS</h1>
        <p className="flex items-center gap-2 text-[13px] text-text-secondary">
          Invited as <Badge variant="blue">{invite?.role.toLowerCase()}</Badge>
          <span className="font-mono">{invite?.email}</span>
        </p>
      </div>

      <div className="rounded-bubble border border-border-1 bg-panel p-5">
        <form onSubmit={submit} className="flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-[13px] text-text-secondary">
            Set a password
            <Input
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 8 characters"
              autoComplete="new-password"
            />
          </label>
          <label className="flex flex-col gap-1 text-[13px] text-text-secondary">
            Confirm password
            <Input
              type="password"
              required
              minLength={8}
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              placeholder="Repeat your password"
              autoComplete="new-password"
            />
          </label>
          {error ? <p className="text-[12px] text-error">{error}</p> : null}
          <Button variant="primary" type="submit" disabled={busy}>
            {busy ? "Creating account…" : "Create account"}
          </Button>
          <div className="my-1 flex items-center gap-3 text-[11px] text-text-muted">
            <span className="h-px flex-1 bg-border-1" />
            or
            <span className="h-px flex-1 bg-border-1" />
          </div>
          <Button variant="secondary" onClick={connectGoogle} disabled={busy}>
            <span className="font-semibold text-[13px]">G</span> Connect Google instead
          </Button>
        </form>
      </div>
    </div>
  );
}
