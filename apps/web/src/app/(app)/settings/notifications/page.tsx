"use client";

import { useEffect, useState } from "react";
import type { Membership } from "@sms/shared";
import { ApiError, getApiClient } from "@/lib/api/client";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";

export default function NotificationsPage() {
  const toast = useToast();
  const [push, setPush] = useState(true);
  const [dailyEmail, setDailyEmail] = useState(true);
  const [dailyRecipients, setDailyRecipients] = useState<"admins" | "chosen">("admins");
  const [bulkComplete, setBulkComplete] = useState(true);
  const [bulkFailed, setBulkFailed] = useState(true);
  const [members, setMembers] = useState<Membership[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getApiClient()
      .listTeam()
      .then(setMembers)
      .catch(() => {});
  }, []);

  return (
    <section className="rounded-bubble border border-border-1 bg-panel">
      <header className="flex h-12 items-center border-b border-border-1 px-4">
        <h1 className="text-[15px] font-semibold">Notifications</h1>
      </header>

      <div className="flex max-w-lg flex-col gap-3 p-4">
        <Checkbox label="Browser push notifications" checked={push} onChange={(e) => setPush(e.target.checked)} />

        <div className="rounded-bubble border border-border-1 p-3">
          <Checkbox label="Daily performance email" checked={dailyEmail} onChange={(e) => setDailyEmail(e.target.checked)} />
          {dailyEmail ? (
            <div className="mt-2">
              <p className="mb-1 text-[12px] text-text-muted">Send to</p>
              <Checkbox label="Owners and admins" checked={dailyRecipients === "admins"} onChange={() => setDailyRecipients("admins")} />
              <Checkbox label="Chosen members only" checked={dailyRecipients === "chosen"} onChange={() => setDailyRecipients("chosen")} />
              {dailyRecipients === "chosen" ? (
                <p className="mt-1 text-[12px] text-text-muted">
                  {members.filter((m) => m.role !== "AGENT").map((m) => m.user.displayName).join(", ") || "no members"} — picking
                  individuals arrives with the real notification service.
                </p>
              ) : null}
            </div>
          ) : null}
        </div>

        <div className="rounded-bubble border border-border-1 p-3">
          <p className="mb-1.5 font-mono text-[11px] tracking-wide text-text-muted uppercase">Bulk campaigns</p>
          <Checkbox label="Email me when a campaign completes" checked={bulkComplete} onChange={(e) => setBulkComplete(e.target.checked)} />
          <Checkbox label="Email me when a campaign fails" checked={bulkFailed} onChange={(e) => setBulkFailed(e.target.checked)} />
        </div>

        <Button
          variant="primary"
          className="self-start"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              // Persisted with the real notification service in Part 2.
              await new Promise((r) => setTimeout(r, 200));
              toast("success", "Notification settings saved (mock).");
            } catch (e) {
              toast("error", e instanceof ApiError ? e.message : "Could not save.");
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? "Saving…" : "Save"}
        </Button>
      </div>
    </section>
  );
}
