"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { motion, useReducedMotion } from "framer-motion";
import { AlertTriangle, Download, Pause, Play, Square } from "lucide-react";
import { useMotionPrefs } from "@sms/ui";
import type { BulkJob, BulkJobRecipient, Contact } from "@sms/shared";
import { ApiError, getClient } from "@/lib/api/client";
import { downloadCsv, toCsv } from "@sms/ui/import-file";
import { Badge } from "@sms/ui";
import { Button } from "@sms/ui";
import { ConfirmDialog } from "@sms/ui";
import { useToast } from "@sms/ui";

const STATUS_STYLE: Record<string, string> = {
  QUEUED: "text-text-muted",
  SENT: "text-text-secondary",
  DELIVERED: "text-blue-strong",
  UNDELIVERED: "text-warning",
  FAILED: "text-error",
  SKIPPED: "text-text-muted",
};

export function CampaignDetail({ id, onBack }: { id?: string; onBack?: () => void }) {
  const params = useParams();
  const routeId = String((Array.isArray(params?.id) ? params.id[0] : params?.id) ?? id ?? "");
  const jobId: string = id ?? routeId;
  const toast = useToast();
  const [job, setJob] = useState<BulkJob | null>(null);
  const [recipients, setRecipients] = useState<BulkJobRecipient[]>([]);
  const [names, setNames] = useState<Map<string, string>>(new Map());
  const [confirm, setConfirm] = useState<"cancel" | null>(null);
  const [busy, setBusy] = useState(false);
  const { reduced } = useMotionPrefs();
  const osReduced = useReducedMotion() ?? false;
  const animate = !(reduced || osReduced);

  const load = useCallback(async () => {
    try {
      const data = await getClient("bulk").getBulkJob(jobId);
      if (data) {
        setJob(data.job);
        setRecipients(data.recipients);
        if (data.recipients.length && data.recipients.some((r) => r.contactId)) {
          const res = await getClient("bulk").listContacts();
          setNames(new Map(res.items.map((c: Contact) => [c.id, `${c.firstName ?? ""} ${c.lastName ?? ""}`.trim() || c.phone])));
        }
      }
    } catch {
      /* keep last state */
    }
  }, [id]);

  useEffect(() => {
    void load();
    // Live progress: mock status events + a polling fallback.
    const off = getClient("bulk").onIncoming((e) => {
      if (e.type === "status" && e.conversationId === jobId) void load();
    });
    const poll = setInterval(() => void load(), 2000);
    return () => {
      off();
      clearInterval(poll);
    };
  }, [jobId, load]);

  const pct = job && job.counts.total > 0 ? Math.round((job.counts.sent / job.counts.total) * 100) : 0;
  const running = job?.status === "RUNNING";

  function action(fn: () => Promise<void>, success: string): Promise<void> {
    setBusy(true);
    return fn()
      .then(() => {
        toast("success", success);
        return load();
      })
      .catch((e) => toast("error", e instanceof ApiError ? e.message : "Something went wrong."))
      .finally(() => setBusy(false));
  }

  function exportFailures() {
    const rows = recipients
      .filter((r) => r.status === "FAILED" || r.status === "UNDELIVERED")
      .map((r) => ({ phone: r.phone, status: r.status, error_code: r.errorCode ?? "", error: r.errorMessage ?? "", sent_at: r.sentAt ?? "" }));
    if (rows.length === 0) {
      toast("info", "No failures to export.");
      return;
    }
    downloadCsv("campaign-failures.csv", toCsv(rows));
    toast("success", `Exported ${rows.length} failures.`);
  }

  if (!job) {
    return <p className="p-6 text-[13px] text-text-muted">Loading campaign…</p>;
  }

  return (
    <section className="rounded-bubble border border-border-1 bg-panel">
      <header className="flex h-12 items-center gap-3 border-b border-border-1 px-4">
        <button type="button" onClick={onBack} className="text-[13px] text-blue-strong hover:underline">
          ← History
        </button>
        <h1 className="text-[15px] font-semibold">{job.name}</h1>
        <Badge variant={job.status === "COMPLETED" ? "blue" : job.status === "RUNNING" ? "dark" : job.status === "CANCELLED" || job.status === "FAILED" ? "error" : "warning"}>
          {job.status.toLowerCase()}
        </Badge>
        <span className="ml-auto flex items-center gap-2">
          {running ? (
            <Button variant="secondary" size="sm" disabled={busy} onClick={() => action(() => getClient("bulk").pauseBulkJob(jobId), "Campaign paused.")}>
              <Pause size={13} /> Pause
            </Button>
          ) : null}
          {job.status === "PAUSED" || job.status === "SCHEDULED" ? (
            <Button variant="primary" size="sm" disabled={busy} onClick={() => action(() => getClient("bulk").resumeBulkJob(jobId), "Campaign running.")}>
              <Play size={13} /> {job.status === "SCHEDULED" ? "Run now" : "Resume"}
            </Button>
          ) : null}
          {running || job.status === "PAUSED" || job.status === "SCHEDULED" ? (
            <Button variant="secondary" size="sm" disabled={busy} onClick={() => setConfirm("cancel")}>
              <Square size={13} /> Cancel
            </Button>
          ) : null}
        </span>
      </header>

      <div className="flex flex-col gap-4 p-4">
        {job.schedule.at ? (
          <p className="text-[12px] text-text-secondary">
            Scheduled for <span className="font-mono">{new Date(job.schedule.at).toLocaleString()}</span>
            {job.schedule.dripCount && job.schedule.dripMinutes ? (
              <> · drip: {job.schedule.dripCount} messages every {job.schedule.dripMinutes} min</>
            ) : null}
            {!job.schedule.windowOff ? <> · window {job.schedule.windowStart}–{job.schedule.windowEnd} contact time</> : " · window off"}
            <span className="text-text-muted"> (simulated at compressed speed)</span>
          </p>
        ) : null}

        {/* Live progress */}
        <div className="flex flex-col gap-1.5">
          <div className="h-3 w-full overflow-hidden rounded-full bg-border-2">
            <motion.div
              className="h-full rounded-full bg-blue-strong"
              initial={false}
              animate={{ width: `${pct}%` }}
              transition={{ duration: animate ? 0.5 : 0, ease: "easeOut" }}
            />
          </div>
          <div className="flex flex-wrap gap-3 font-mono text-[12px] text-text-secondary">
            <span>{job.counts.sent}/{job.counts.total} sent ({pct}%)</span>
            <span className="text-blue-strong">{job.counts.delivered} delivered</span>
            <span className="text-warning">{recipients.filter((r) => r.status === "UNDELIVERED").length} undelivered</span>
            <span className="text-error">{job.counts.failed} failed</span>
          </div>
        </div>

        <div className="flex items-center justify-between">
          <h2 className="text-[13px] font-semibold">Recipients</h2>
          <Button variant="secondary" size="sm" onClick={exportFailures}>
            <Download size={12} /> Export failures
          </Button>
        </div>

        <RecipientsTable recipients={recipients} names={names} />

        {job.counts.total > 0 && job.counts.failed + recipients.filter((r) => r.status === "UNDELIVERED").length === 0 && job.status === "RUNNING" ? (
          <p className="flex items-center gap-1.5 text-[12px] text-text-muted">
            <AlertTriangle size={12} /> Failures will appear here as the simulation runs.
          </p>
        ) : null}
      </div>

      <ConfirmDialog
        open={confirm !== null}
        title="Cancel campaign"
        description="Contacts still queued will not receive the message. This cannot be undone."
        confirmLabel="Cancel campaign"
        danger
        busy={busy}
        onClose={() => setConfirm(null)}
        onConfirm={() => action(() => getClient("bulk").cancelBulkJob(jobId), "Campaign cancelled.").then(() => setConfirm(null))}
      />
    </section>
  );
}

function RecipientsTable({ recipients, names }: { recipients: BulkJobRecipient[]; names: Map<string, string> }) {
  const [sortDesc, setSortDesc] = useState(false);
  const { reduced } = useMotionPrefs();
  const osReduced = useReducedMotion() ?? false;
  const animate = !(reduced || osReduced);
  const rows = useMemo(() => {
    const out = [...recipients];
    out.sort((a, b) => (a.phone < b.phone ? (sortDesc ? 1 : -1) : sortDesc ? -1 : 1));
    return out;
  }, [recipients, sortDesc]);

  return (
    <div className="overflow-x-auto rounded-bubble border border-border-1">
      <table className="w-full text-left text-[13px]">
        <thead>
          <tr className="border-b border-border-1 text-[12px] text-text-secondary">
            <th className="px-3 py-2 font-medium">
              <button type="button" className="inline-flex items-center gap-1 hover:text-charcoal" onClick={() => setSortDesc((v) => !v)}>
                Phone
              </button>
            </th>
            <th className="px-3 py-2 font-medium">Name</th>
            <th className="px-3 py-2 font-medium">Status</th>
            <th className="px-3 py-2 font-medium">Error</th>
            <th className="px-3 py-2 font-medium">Sent</th>
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, 300).map((r, i) => (
            <motion.tr
              key={r.id}
              className="border-b border-border-2 last:border-0 hover:bg-cloud-grey"
              initial={animate && i < 20 ? { opacity: 0 } : false}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.25, delay: animate && i < 20 ? Math.min(i * 0.02, 0.4) : 0 }}
            >
              <td className="px-3 py-1.5 font-mono text-[12px]">{r.phone}</td>
              <td className="px-3 py-1.5">{r.contactId ? (names.get(r.contactId) ?? "—") : "—"}</td>
              <td className={`px-3 py-1.5 ${STATUS_STYLE[r.status]}`}>{r.status.toLowerCase()}</td>
              <td className="px-3 py-1.5 text-[12px] text-text-secondary">
                {r.errorCode ? <span className="font-mono text-error">{r.errorCode}</span> : null} {r.errorMessage ?? ""}
              </td>
              <td className="px-3 py-1.5 font-mono text-[11px] text-text-muted">{r.sentAt ? new Date(r.sentAt).toLocaleTimeString() : "—"}</td>
            </motion.tr>
          ))}
          {rows.length === 0 ? (
            <tr><td colSpan={5} className="px-3 py-6 text-center text-text-muted">No recipients.</td></tr>
          ) : null}
        </tbody>
      </table>
      {rows.length > 300 ? (
        <p className="border-t border-border-2 px-3 py-2 text-[12px] text-text-muted">
          Showing the first 300 of {rows.length} rows — export failures for the full list.
        </p>
      ) : null}
    </div>
  );
}
