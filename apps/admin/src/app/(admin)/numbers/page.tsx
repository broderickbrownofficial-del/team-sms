"use client";

import { useEffect, useState } from "react";
import type { AdminStats } from "@sms/shared";
import { getApiClient } from "@sms/mock";
import { Badge } from "@sms/ui";
import { Select } from "@sms/ui";

export default function NumbersPage() {
  const [workspaces, setWorkspaces] = useState<Array<{ id: string; name: string }>>([]);
  const [ws, setWs] = useState("all");
  const [rows, setRows] = useState<AdminStats["numbers"]>([]);

  useEffect(() => {
    getApiClient()
      .listWorkspaces()
      .then(setWorkspaces)
      .catch(() => {});
  }, []);

  useEffect(() => {
    getApiClient()
      .getAdminOverview(30, ws)
      .then((s) => setRows(s.numbers))
      .catch((e) => console.error(e));
  }, [ws]);

  return (
    <div className="flex flex-col gap-4">
      <header className="flex items-center justify-between">
        <h1 className="text-[17px] font-semibold">Numbers</h1>
        <label className="flex items-center gap-1.5 text-[13px] text-text-secondary">
          Workspace
          <Select value={ws} onChange={(e) => setWs(e.target.value)} className="w-52 text-[13px]">
            <option value="all">All my workspaces</option>
            {workspaces.map((w) => (
              <option key={w.id} value={w.id}>{w.name}</option>
            ))}
          </Select>
        </label>
      </header>

      <section className="rounded-bubble border border-border-1 bg-panel p-4">
        <div className="overflow-x-auto rounded-bubble border border-border-1">
          <table className="w-full text-left text-[13px]">
            <thead>
              <tr className="border-b border-border-1 text-[12px] text-text-secondary">
                <th className="px-3 py-2 font-medium">Workspace</th>
                <th className="px-3 py-2 font-medium">Number</th>
                <th className="px-3 py-2 font-medium">Status</th>
                <th className="px-3 py-2 font-medium">Registration</th>
                <th className="px-3 py-2 text-right font-medium">Sent</th>
                <th className="px-3 py-2 text-right font-medium">Delivered</th>
                <th className="px-3 py-2 text-right font-medium">Failed</th>
                <th className="px-3 py-2 text-right font-medium">Undelivered</th>
                <th className="px-3 py-2 text-right font-medium">Opt-outs</th>
                <th className="px-3 py-2 text-right font-medium">Last activity</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr><td colSpan={10} className="px-3 py-8 text-center text-text-muted">No numbers.</td></tr>
              ) : (
                rows.map((n) => (
                  <tr key={n.workspaceId} className="border-b border-border-2 last:border-0 hover:bg-cloud-grey">
                    <td className="px-3 py-2 font-medium">{n.name}</td>
                    <td className="px-3 py-2 font-mono text-[12px]">{n.number}</td>
                    <td className="px-3 py-2"><Badge variant={n.status === "ACTIVE" ? "blue" : "warning"}>{n.status.toLowerCase()}</Badge></td>
                    <td className="px-3 py-2"><Badge variant={n.registrationStatus === "VERIFIED" ? "blue" : "warning"}>{n.registrationStatus.toLowerCase()}</Badge></td>
                    <td className="px-3 py-2 text-right font-mono">{n.sent}</td>
                    <td className="px-3 py-2 text-right font-mono">{n.delivered}</td>
                    <td className="px-3 py-2 text-right font-mono">{n.failed}</td>
                    <td className="px-3 py-2 text-right font-mono">{n.undelivered}</td>
                    <td className="px-3 py-2 text-right font-mono">{n.optOuts}</td>
                    <td className="px-3 py-2 text-right font-mono text-[11px] text-text-muted">{n.lastActivityAt ? new Date(n.lastActivityAt).toLocaleString() : "—"}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
