"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CalendarClock, CheckCircle2 } from "lucide-react";
import type { FollowUp, Membership } from "@sms/shared";
import { ApiError, getApiClient } from "@/lib/api/client";
import { getClient } from "@/lib/api/client";
import { relative } from "@sms/ui/time";
import { Badge } from "@sms/ui";
import { Button } from "@sms/ui";
import { Select } from "@sms/ui";
import { useToast } from "@sms/ui";

type DueFilter = "all" | "overdue" | "today" | "week";

const shownReminders = new Set<string>();

export function FollowUpsView() {
  const toast = useToast();
  const [followUps, setFollowUps] = useState<FollowUp[]>([]);
  const [members, setMembers] = useState<Membership[]>([]);
  const [owner, setOwner] = useState("");
  const [due, setDue] = useState<DueFilter>("all");
  const [tag, setTag] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(() => {
    getClient("settings")
      .listFollowUps()
      .then(setFollowUps)
      .catch(() => {});
    getClient("settings")
      .listTeam()
      .then(setMembers)
      .catch(() => {});
  }, []);

  useEffect(load, [load]);

  // Reminder toast when a follow-up comes due (once per follow-up).
  const followUpsRef = useRef<FollowUp[]>([]);
  followUpsRef.current = followUps;
  useEffect(() => {
    const check = () => {
      for (const f of followUpsRef.current) {
        if (shownReminders.has(f.id)) continue;
        if (new Date(f.dueAt).getTime() <= Date.now()) {
          shownReminders.add(f.id);
          toast("info", `Follow-up due: ${f.note}`);
        }
      }
    };
    check();
    const t = setInterval(check, 15_000);
    return () => clearInterval(t);
  }, [toast]);

  const tags = Array.from(new Set(followUps.flatMap((f) => f.tags)));
  const ownerName = (id: string) => members.find((m) => m.user.id === id)?.user.displayName ?? "—";

  const filtered = followUps.filter((f) => {
    if (owner && f.ownerId !== owner) return false;
    if (tag && !f.tags.includes(tag)) return false;
    const dueAt = new Date(f.dueAt).getTime();
    if (due === "overdue" && dueAt >= Date.now()) return false;
    if (due === "today" && new Date(f.dueAt).toDateString() !== new Date().toDateString()) return false;
    if (due === "week" && dueAt > Date.now() + 7 * 86_400_000) return false;
    return true;
  });

  function done(id: string) {
    setBusyId(id);
    getClient("settings")
      .markFollowUpDone(id)
      .then(() => {
        toast("success", "Follow-up marked done.");
        load();
      })
      .catch((e) => toast("error", e instanceof ApiError ? e.message : "Could not update."))
      .finally(() => setBusyId(null));
  }

  return (
    <section className="rounded-bubble border border-border-1 bg-panel">
      <header className="flex h-12 items-center justify-between border-b border-border-1 px-4">
        <h1 className="text-[15px] font-semibold">Follow-ups</h1>
        <span className="font-mono text-[12px] text-text-muted">{filtered.length} pending</span>
      </header>

      <div className="flex flex-wrap items-center gap-3 border-b border-border-1 p-3 text-[13px]">
        <label className="flex items-center gap-1.5 text-text-secondary">
          Owner
          <Select value={owner} onChange={(e) => setOwner(e.target.value)} className="w-44 text-[13px]">
            <option value="">Everyone</option>
            {members.map((m) => (
              <option key={m.user.id} value={m.user.id}>{m.user.displayName}</option>
            ))}
          </Select>
        </label>
        <label className="flex items-center gap-1.5 text-text-secondary">
          Due
          <Select value={due} onChange={(e) => setDue(e.target.value as DueFilter)} className="w-36 text-[13px]">
            <option value="all">Any time</option>
            <option value="overdue">Overdue</option>
            <option value="today">Today</option>
            <option value="week">This week</option>
          </Select>
        </label>
        <label className="flex items-center gap-1.5 text-text-secondary">
          Tag
          <Select value={tag} onChange={(e) => setTag(e.target.value)} className="w-36 text-[13px]">
            <option value="">Any tag</option>
            {tags.map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </Select>
        </label>
      </div>

      <div className="flex flex-col">
        {filtered.length === 0 ? (
          <p className="px-4 py-10 text-center text-[13px] text-text-muted">Nothing pending. Nice.</p>
        ) : (
          filtered
            .slice()
            .sort((a, b) => (a.dueAt < b.dueAt ? -1 : 1))
            .map((f) => {
              const overdue = new Date(f.dueAt).getTime() <= Date.now();
              return (
                <div key={f.id} className="flex items-center gap-3 border-b border-border-2 px-4 py-3 last:border-0">
                  <CalendarClock size={16} className={overdue ? "text-warning" : "text-text-muted"} />
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px]">{f.note}</p>
                    <p className="text-[12px] text-text-muted">
                      {ownerName(f.ownerId)} · due{" "}
                      <span className={overdue ? "font-medium text-warning" : ""}>{relative(f.dueAt)}</span>
                    </p>
                  </div>
                  <span className="flex flex-wrap items-center gap-1">
                    {f.tags.map((t) => (
                      <Badge key={t} variant={overdue ? "warning" : "neutral"}>{t}</Badge>
                    ))}
                  </span>
                  <Button variant="secondary" size="sm" disabled={busyId === f.id} onClick={() => done(f.id)}>
                    <CheckCircle2 size={13} /> Done
                  </Button>
                </div>
              );
            })
        )}
      </div>
    </section>
  );
}
