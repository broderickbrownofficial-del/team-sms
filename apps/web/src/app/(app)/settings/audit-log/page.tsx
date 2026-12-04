"use client";

import { useCallback, useEffect, useState } from "react";
import type { AuditEntry } from "@sms/shared";
import { getApiClient } from "@/lib/api/client";
import { Badge } from "@/components/ui/badge";
import { Select } from "@/components/ui/select";

const ACTION_STYLES: Record<string, "neutral" | "blue" | "warning" | "error" | "dark"> = {
  "sign-in": "blue",
  invite: "blue",
  "role-change": "warning",
  "business-profile": "neutral",
  password: "neutral",
  profile: "neutral",
  "api-key": "dark",
  webhook: "neutral",
  "bulk-send": "dark",
  import: "neutral",
  "workspace-delete": "error",
};

export default function AuditLogPage() {
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [action, setAction] = useState("");

  const load = useCallback(() => {
    getApiClient()
      .listAuditLog()
      .then(setEntries)
      .catch(() => {});
  }, []);

  useEffect(load, [load]);

  const actions = Array.from(new Set(entries.map((e) => e.action)));
  const filtered = entries.filter((e) => !action || e.action === action);

  return (
    <section className="rounded-bubble border border-border-1 bg-panel">
      <header className="flex h-12 items-center justify-between border-b border-border-1 px-4">
        <h1 className="text-[15px] font-semibold">Audit log</h1>
        <span className="font-mono text-[12px] text-text-muted">{filtered.length} entries</span>
      </header>

      <div className="p-4">
        <div className="mb-3 flex items-center gap-2">
          <label className="flex items-center gap-1.5 text-[13px] text-text-secondary">
            Action
            <Select value={action} onChange={(e) => setAction(e.target.value)} className="w-48 text-[13px]">
              <option value="">All actions</option>
              {actions.map((a) => (
                <option key={a} value={a}>{a}</option>
              ))}
            </Select>
          </label>
        </div>

        <div className="flex flex-col">
          {filtered.length === 0 ? (
            <p className="px-3 py-8 text-center text-[13px] text-text-muted">Nothing logged yet.</p>
          ) : (
            filtered.map((e) => (
              <div key={e.id} className="flex items-start gap-3 border-b border-border-2 px-1 py-2.5 last:border-0">
                <span className="w-40 shrink-0 font-mono text-[11px] text-text-muted">
                  {new Date(e.at).toLocaleString()}
                </span>
                <Badge variant={ACTION_STYLES[e.action] ?? "neutral"}>{e.action}</Badge>
                <span className="min-w-0 flex-1 text-[13px]">{e.detail}</span>
              </div>
            ))
          )}
        </div>
        {entries.length > 0 ? (
          <p className="mt-3 text-[12px] text-text-muted">
            Sign-ins, invites, role changes, channel changes, exports, bulk sends and deletions are logged here.
          </p>
        ) : null}
      </div>
    </section>
  );
}
