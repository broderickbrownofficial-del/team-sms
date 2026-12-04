"use client";

import { useCallback, useEffect, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Download } from "lucide-react";
import type { AdminStats, Workspace } from "@sms/shared";
import { ApiError, getApiClient } from "@sms/mock";
import { useMotionPrefs, CountUp } from "@sms/ui";
import { downloadCsv, toCsv } from "@sms/ui/import-file";
import { Badge } from "@sms/ui";
import { Button } from "@sms/ui";
import { Select } from "@sms/ui";
import { useToast } from "@sms/ui";

const RANGES = [
  { id: "1", label: "Today" },
  { id: "7", label: "7 days" },
  { id: "30", label: "30 days" },
];

export default function DashboardPage() {
  const toast = useToast();
  const { reduced } = useMotionPrefs();
  const osReduced = useReducedMotion() ?? false;
  const animate = !(reduced || osReduced);
  const [workspaces, setWorkspaces] = useState<Array<Workspace & { unreadCount: number }>>([]);
  const [rangeDays, setRangeDays] = useState("7");
  const [wsFilter, setWsFilter] = useState("all");
  const [stats, setStats] = useState<AdminStats | null>(null);

  const load = useCallback(() => {
    getApiClient()
      .getAdminOverview(Number(rangeDays), wsFilter)
      .then(setStats)
      .catch((e) => toast("error", e instanceof ApiError ? e.message : "Could not load stats."));
  }, [rangeDays, wsFilter, toast]);

  useEffect(() => {
    getApiClient()
      .listWorkspaces()
      .then(setWorkspaces)
      .catch(() => {});
  }, []);

  useEffect(load, [load]);

  const maxDay = Math.max(1, ...(stats?.perDay ?? []).map((d) => d.delivered + d.undelivered + d.failed));
  const pctDelivered = stats && stats.totals.sent > 0 ? Math.round((stats.totals.delivered / stats.totals.sent) * 100) : 0;

  function exportCsv() {
    if (!stats) return;
    const rows = stats.numbers.map((n) => ({
      workspace: n.name,
      number: n.number,
      status: n.status,
      registration: n.registrationStatus,
      sent: n.sent,
      delivered: n.delivered,
      failed: n.failed,
      undelivered: n.undelivered,
      opt_outs: n.optOuts,
      last_activity: n.lastActivityAt ?? "",
    }));
    downloadCsv(`admin-export-${rangeDays}d.csv`, toCsv(rows));
    toast("success", "Exported numbers table (opens in Excel).");
  }

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="text-[17px] font-semibold">Dashboard</h1>
        <div className="flex items-center gap-1.5">
          {RANGES.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => setRangeDays(r.id)}
              className={`rounded-btn px-2.5 py-1 text-[12px] font-medium ${rangeDays === r.id ? "bg-charcoal text-white" : "bg-border-2 text-text-secondary hover:bg-border-3"}`}
            >
              {r.label}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-1.5 text-[13px] text-text-secondary">
          Workspace
          <Select value={wsFilter} onChange={(e) => setWsFilter(e.target.value)} className="w-52 text-[13px]">
            <option value="all">All my workspaces</option>
            {workspaces.map((w) => (
              <option key={w.id} value={w.id}>{w.name}</option>
            ))}
          </Select>
        </label>
        <Button variant="secondary" size="sm" className="ml-auto" onClick={exportCsv}>
          <Download size={13} /> Export CSV
        </Button>
      </header>

      {!stats ? (
        <p className="text-[13px] text-text-muted">Loading…</p>
      ) : (
        <>
          {/* Totals cards — fade in one after another, numbers count up */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {[
              { label: "Sent", node: <Card label="Sent" value={stats.totals.sent} /> },
              { label: "Delivered", node: <Card label="Delivered" value={stats.totals.delivered} sub={`${pctDelivered}% of sent`} tone="blue" /> },
              { label: "Failed", node: <Card label="Failed" value={stats.totals.failed} tone="error" /> },
              { label: "Undelivered", node: <Card label="Undelivered" value={stats.totals.undelivered} tone="warning" /> },
              { label: "Opt-outs", node: <Card label="Opt-outs" value={stats.totals.optOuts} /> },
              { label: "Replies", node: <Card label="Replies" value={stats.totals.replies} /> },
            ].map((c, i) => (
              <motion.div
                key={c.label}
                initial={animate ? { opacity: 0, y: 8 } : false}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25, delay: animate ? i * 0.04 : 0 }}
              >
                {c.node}
              </motion.div>
            ))}
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            {/* Messages per day: stacked bars */}
            <section className="rounded-bubble border border-border-1 bg-panel p-4 lg:col-span-2">
              <h2 className="mb-4 text-[13px] font-semibold">Messages per day</h2>
              <div className="flex h-44 items-end gap-1.5">
                {stats.perDay.length === 0 ? (
                  <p className="w-full text-center text-[12px] text-text-muted">No messages in this range.</p>
                ) : (
                  stats.perDay.map((d, i) => {
                    const total = d.delivered + d.undelivered + d.failed;
                    return (
                      <div key={d.date} className="flex flex-1 flex-col items-center gap-1" title={`${d.date}: ${d.delivered} delivered, ${d.undelivered} undelivered, ${d.failed} failed`}>
                        <motion.div
                          className="flex h-36 w-full max-w-10 origin-bottom flex-col justify-end overflow-hidden rounded-[4px]"
                          initial={animate ? { scaleY: 0 } : false}
                          animate={{ scaleY: 1 }}
                          transition={{ duration: 0.4, delay: animate ? i * 0.03 : 0, ease: "easeOut" }}
                        >
                          <div className="w-full bg-error/70" style={{ height: `${(d.failed / maxDay) * 100}%` }} />
                          <div className="w-full bg-warning/70" style={{ height: `${(d.undelivered / maxDay) * 100}%` }} />
                          <div className="w-full bg-blue-strong" style={{ height: `${(d.delivered / maxDay) * 100}%` }} />
                        </motion.div>
                        <span className="font-mono text-[9px] text-text-muted">{d.date.slice(5)}</span>
                        <span className="font-mono text-[9px] text-text-secondary">{total}</span>
                      </div>
                    );
                  })
                )}
              </div>
              <div className="mt-3 flex gap-4 text-[11px] text-text-secondary">
                <span className="flex items-center gap-1"><span className="size-2 rounded-full bg-blue-strong" /> delivered</span>
                <span className="flex items-center gap-1"><span className="size-2 rounded-full bg-warning/70" /> undelivered</span>
                <span className="flex items-center gap-1"><span className="size-2 rounded-full bg-error/70" /> failed</span>
              </div>
            </section>

            {/* Why messages failed */}
            <section className="rounded-bubble border border-border-1 bg-panel p-4">
              <h2 className="mb-3 text-[13px] font-semibold">Why messages failed</h2>
              {stats.failures.length === 0 ? (
                <p className="text-[12px] text-text-muted">No failures in this range.</p>
              ) : (
                <div className="flex flex-col gap-2">
                  {stats.failures.map((f, i) => {
                    const max = Math.max(...stats.failures.map((x) => x.count), 1);
                    return (
                      <div key={f.code} className="flex items-center gap-2 text-[13px]">
                        <span className="w-14 font-mono text-error">{f.code}</span>
                        <span className="relative min-w-0 flex-1">
                          <motion.span
                            className="block h-1.5 rounded-full bg-error/30"
                            initial={animate ? { width: 0 } : false}
                            animate={{ width: `${(f.count / max) * 100}%` }}
                            transition={{ duration: 0.4, delay: animate ? i * 0.04 : 0, ease: "easeOut" }}
                          />
                        </span>
                        <span className="font-mono">{f.count}</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>

          {/* Numbers table */}
          <section className="rounded-bubble border border-border-1 bg-panel p-4">
            <h2 className="mb-3 text-[13px] font-semibold">Numbers</h2>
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
                  {stats.numbers.map((n, i) => (
                    <motion.tr
                      key={n.workspaceId}
                      className="border-b border-border-2 last:border-0"
                      initial={animate && i < 20 ? { opacity: 0 } : false}
                      animate={{ opacity: 1 }}
                      transition={{ duration: 0.25, delay: animate && i < 20 ? i * 0.03 : 0 }}
                    >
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
                    </motion.tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Team table */}
          <section className="rounded-bubble border border-border-1 bg-panel p-4">
            <h2 className="mb-3 text-[13px] font-semibold">Team</h2>
            <div className="overflow-x-auto rounded-bubble border border-border-1">
              <table className="w-full text-left text-[13px]">
                <thead>
                  <tr className="border-b border-border-1 text-[12px] text-text-secondary">
                    <th className="px-3 py-2 font-medium">Member</th>
                    <th className="px-3 py-2 font-medium">Role</th>
                    <th className="px-3 py-2 font-medium">Status</th>
                    <th className="px-3 py-2 text-right font-medium">Sent</th>
                    <th className="px-3 py-2 text-right font-medium">Delivered</th>
                    <th className="px-3 py-2 text-right font-medium">Failed</th>
                    <th className="px-3 py-2 text-right font-medium">Opt-outs</th>
                    <th className="px-3 py-2 text-right font-medium">Replies handled</th>
                    <th className="px-3 py-2 text-right font-medium">Last sign-in</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.team.map((t, i) => (
                    <motion.tr
                      key={t.userId}
                      className="border-b border-border-2 last:border-0"
                      initial={animate && i < 20 ? { opacity: 0 } : false}
                      animate={{ opacity: 1 }}
                      transition={{ duration: 0.25, delay: animate && i < 20 ? i * 0.03 : 0 }}
                    >
                      <td className="px-3 py-2 font-medium">{t.displayName}</td>
                      <td className="px-3 py-2">{t.role.toLowerCase()}</td>
                      <td className="px-3 py-2"><Badge variant={t.status === "ACTIVE" ? "blue" : "error"}>{t.status.toLowerCase()}</Badge></td>
                      <td className="px-3 py-2 text-right font-mono">{t.sent}</td>
                      <td className="px-3 py-2 text-right font-mono">{t.delivered}</td>
                      <td className="px-3 py-2 text-right font-mono">{t.failed}</td>
                      <td className="px-3 py-2 text-right font-mono">{t.optOuts}</td>
                      <td className="px-3 py-2 text-right font-mono">{t.repliesHandled}</td>
                      <td className="px-3 py-2 text-right font-mono text-[11px] text-text-muted">{t.lastSignInAt ? new Date(t.lastSignInAt).toLocaleString() : "—"}</td>
                    </motion.tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-[11px] text-text-muted">
              Rows are per workspace — the same person can appear once per workspace they work in. Totals equal the
              sum of the number rows.
            </p>
          </section>

          {/* Recent opt-outs */}
          <section className="rounded-bubble border border-border-1 bg-panel p-4">
            <h2 className="mb-3 text-[13px] font-semibold">Recent opt-outs</h2>
            {stats.recentOptOuts.length === 0 ? (
              <p className="text-[12px] text-text-muted">No opt-outs in this range.</p>
            ) : (
              <div className="flex flex-col">
                {stats.recentOptOuts.map((o, i) => (
                  <div key={`${o.contactId}-${i}`} className="flex flex-wrap items-center gap-3 border-b border-border-2 py-2 text-[13px] last:border-0">
                    <span className="font-mono text-[12px]">{o.phone}</span>
                    <Badge variant="error">replied {o.repliedText}</Badge>
                    <span className="text-text-muted">via {stats.numbers.find((n) => n.workspaceId === o.workspaceId)?.name ?? "workspace"}</span>
                    <span className="ml-auto font-mono text-[11px] text-text-muted">{new Date(o.at).toLocaleString()}</span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

function Card({ label, value, sub, tone }: { label: string; value: number; sub?: string; tone?: "blue" | "error" | "warning" }) {
  const valueColor = tone === "blue" ? "text-blue-strong" : tone === "error" ? "text-error" : tone === "warning" ? "text-warning" : "text-charcoal";
  return (
    <div className="rounded-bubble border border-border-1 bg-panel p-3">
      <p className="text-[12px] text-text-secondary">{label}</p>
      <p className={`text-[22px] leading-7 ${valueColor}`}>
        <CountUp value={value} />
      </p>
      {sub ? <p className="text-[11px] text-text-muted">{sub}</p> : null}
    </div>
  );
}
