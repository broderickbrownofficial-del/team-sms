"use client";

import { useEffect, useRef, useState } from "react";
import { ApiError, getApiClient } from "@/lib/api/client";
import { useMe } from "@/components/shell/me-context";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/ui/toast";

export default function MyProfilePage() {
  const { me, refresh } = useMe();
  const toast = useToast();
  const [displayName, setDisplayName] = useState("");
  const [photo, setPhoto] = useState<string | null>(null);
  const [signature, setSignature] = useState("");
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const [pwOpen, setPwOpen] = useState(false);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [pwError, setPwError] = useState("");

  useEffect(() => {
    if (me) {
      setDisplayName(me.displayName);
      setPhoto(me.photoUrl);
      setSignature(me.signature ?? "");
    }
  }, [me]);

  if (!me) return null;

  return (
    <section className="rounded-bubble border border-border-1 bg-panel">
      <header className="flex h-12 items-center border-b border-border-1 px-4">
        <h1 className="text-[15px] font-semibold">My profile</h1>
      </header>

      <div className="flex max-w-md flex-col gap-4 p-4">
        <div className="flex items-center gap-4">
          <Avatar name={displayName || me.email} size="lg" />
          <div>
            <Button variant="secondary" size="sm" onClick={() => fileRef.current?.click()}>Upload photo</Button>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) setPhoto(URL.createObjectURL(f));
              }}
            />
            <p className="mt-1 text-[11px] text-text-muted">Shown next to your messages and in the team list.</p>
          </div>
        </div>

        <label className="flex flex-col gap-1 text-[13px] text-text-secondary">
          Display name
          <Input value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1 text-[13px] text-text-secondary">
          Email
          <Input value={me.email} disabled />
        </label>
        <label className="flex flex-col gap-1 text-[13px] text-text-secondary">
          Signature — auto-added to composed and reply messages
          <Textarea value={signature} onChange={(e) => setSignature(e.target.value)} rows={2} placeholder="— Mike · Team SMS" />
        </label>

        <div className="grid grid-cols-2 gap-2 text-[13px] text-text-secondary">
          <div>Sign-in type<div className="text-charcoal">Password + email code</div></div>
          <div>Account created<div className="font-mono text-charcoal">{new Date(me.createdAt).toLocaleDateString()}</div></div>
          <div>Signed in since<div className="font-mono text-charcoal">{me.lastSignInAt ? new Date(me.lastSignInAt).toLocaleString() : "—"}</div></div>
        </div>

        <Button
          variant="primary"
          className="self-start"
          disabled={busy || !displayName.trim()}
          onClick={async () => {
            setBusy(true);
            try {
              await getApiClient().updateMyProfile({ displayName: displayName.trim(), photoUrl: photo, signature: signature || null });
              await refresh();
              toast("success", "Profile saved.");
            } catch (e) {
              toast("error", e instanceof ApiError ? e.message : "Could not save.");
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? "Saving…" : "Save profile"}
        </Button>

        {/* Change password */}
        <div className="rounded-bubble border border-border-1 p-3">
          <p className="mb-2 font-mono text-[11px] tracking-wide text-text-muted uppercase">Change password</p>
          {!pwOpen ? (
            <Button variant="secondary" size="sm" onClick={() => setPwOpen(true)}>Change password</Button>
          ) : (
            <div className="flex flex-col gap-2">
              <Input type="password" value={current} onChange={(e) => setCurrent(e.target.value)} placeholder="Current password" autoComplete="current-password" />
              <Input type="password" value={next} onChange={(e) => setNext(e.target.value)} placeholder="New password (min 8 characters)" autoComplete="new-password" />
              <Input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="Repeat new password" autoComplete="new-password" />
              {pwError ? <p className="text-[12px] text-error">{pwError}</p> : null}
              <div className="flex gap-2">
                <Button
                  variant="primary"
                  size="sm"
                  disabled={!current || next.length < 8 || next !== confirm}
                  onClick={async () => {
                    setPwError("");
                    try {
                      await getApiClient().changePassword({ current, next });
                      toast("success", "Password changed.");
                      setPwOpen(false);
                      setCurrent("");
                      setNext("");
                      setConfirm("");
                    } catch (e) {
                      setPwError(e instanceof ApiError ? e.message : "Could not change password.");
                    }
                  }}
                >
                  Change password
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setPwOpen(false)}>Cancel</Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
