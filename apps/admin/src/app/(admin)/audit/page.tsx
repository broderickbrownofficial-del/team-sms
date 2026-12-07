"use client";

import { useCallback, useEffect, useState } from "react";

import { Badge } from "@sms/ui";
import { Select } from "@sms/ui";
import { getAdminClient } from "../../../lib/api";

const ACTION_STYLES: Record<string, "neutral" | "blue" | "warning" | "error" | "dark"> = {
  "sign-in": "blue",
  invite: "blue",
  "role-change": "warning",
  "bulk-send": "dark",
  "workspace-create": "dark",
  "member-add": "blue",
  "member-remove": "warning",
  "global-block": "warning",
  "workspace-delete": "error",
};

export default function AdminAuditPage() {
  const [rows, setRows] = useState<Array<AuditEntryType>>([]);
  const [workspaces, setWorkspaces] = useState<Array<{ id: string; name: string }>>([]);
  const [ws, setWs] = useState("all");
  const [person, setPerson] = useState("");
  const [action, setAction] = useState("");

  const load = useCallback(() => {
    getAdminClient()
      .listAuditLogAdmin(ws, person || null, action || null)
      .then(setRows)
      .catch((e) => console.error(e));
  }, [ws, person, action]);

  useEffect(() => {
    getAdminClient()
      .listWorkspaces()
      .then(setWorkspaces)
      .catch(() => {});
  }, []);

  useEffect(load, [load]);

  const people = Array.from(new Set(rows.map((r) => r.person).filter((p): p is string => !!p)));
  const actions = Array.from(new Set(rows.map((r) => r.action)));

  return (
    <div className="flex flex-col gap-4">
      <header className="flex items-center justify-between">
        <h1 className="text-[17px] font-semibold">Audit log</h1>
        <span className="font-mono text-[12px] text-text-muted">{rows.length} entries</span>
      </header>

      <section className="rounded-bubble border border-border-1 bg-panel p-4">
        <div className="mb-3 flex flex-wrap items-center gap-3 text-[13px] text-text-secondary">
          <label className="flex items-center gap-1.5">
            Workspace
            <Select value={ws} onChange={(e) => setWs(e.target.value)} className="w-48 text-[13px]">
              <option value="all">All my workspaces</option>
              {workspaces.map((w) => (
                <option key={w.id} value={w.id}>{w.name}</option>
              ))}
            </Select>
          </label>
          <label className="flex items-center gap-1.5">
            Person
            <Select value={person} onChange={(e) => setPerson(e.target.value)} className="w-44 text-[13px]">
              <option value="">Everyone</option>
              {people.map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </Select>
          </label>
          <label className="flex items-center gap-1.5">
            Action
            <Select value={action} onChange={(e) => setAction(e.target.value)} className="w-44 text-[13px]">
              <option value="">All actions</option>
              {actions.map((a) => (
                <option key={a} value={a}>{a}</option>
              ))}
            </Select>
          </label>
        </div>

        <div className="flex flex-col">
          {rows.length === 0 ? (
            <p className="px-3 py-8 text-center text-[13px] text-text-muted">Nothing logged for this filter.</p>
          ) : (
            rows.map((e) => (
              <div key={`${e.id}-${e.workspaceId}`} className="flex items-start gap-3 border-b border-border-2 py-2.5 last:border-0">
                <span className="w-40 shrink-0 font-mono text-[11px] text-text-muted">{new Date(e.at).toLocaleString()}</span>
                <Badge variant="neutral">{e.workspaceName}</Badge>
                <Badge variant={ACTION_STYLES[e.action] ?? "neutral"}>{e.action}</Badge>
                <span className="min-w-0 flex-1 text-[13px]">{e.detail}</span>
                {e.person ? <span className="shrink-0 text-[12px] text-text-muted">{e.person}</span> : null}
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}

type AuditEntryType = {
  id: string;
  workspaceId: string;
  workspaceName: string;
  action: string;
  detail: string;
  person: string | null;
  at: string;
};
