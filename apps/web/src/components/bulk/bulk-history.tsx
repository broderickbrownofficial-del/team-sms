"use client";

import { useEffect, useState } from "react";
import type { BulkJob } from "@sms/shared";
import { getApiClient } from "@/lib/api/client";
import { DataTable } from "@sms/ui";
import { Badge } from "@sms/ui";

export function BulkHistory({ onOpen }: { onOpen?: (id: string) => void }) {
  const [jobs, setJobs] = useState<BulkJob[]>([]);

  useEffect(() => {
    getApiClient()
      .listBulkJobs()
      .then(setJobs)
      .catch(() => {});
  }, []);

  return (
    <DataTable
      rows={jobs}
      rowKey={(j) => j.id}
      pageSize={10}
      emptyMessage="No campaigns yet."
      columns={[
        {
          key: "name",
          header: "Campaign",
          sortable: true,
          value: (j) => j.name,
          render: (j) => (
            <button
              type="button"
              onClick={() => (onOpen ? onOpen(j.id) : null)}
              className="font-medium text-blue-strong hover:underline"
            >
              {j.name}
            </button>
          ),
        },
        {
          key: "via",
          header: "Via",
          value: (j) => j.via,
          render: (j) => <Badge variant={j.via === "BULK_SERVICE" ? "blue" : "neutral"}>{j.via === "BULK_SERVICE" ? "bulk service" : "number"}</Badge>,
        },
        { key: "recipients", header: "Recipients", align: "right", sortable: true, value: (j) => j.counts.total, render: (j) => <span className="font-mono">{j.counts.total}</span> },
        { key: "delivered", header: "Delivered", align: "right", sortable: true, value: (j) => j.counts.delivered, render: (j) => <span className="font-mono text-blue-strong">{j.counts.delivered}</span> },
        { key: "failed", header: "Failed", align: "right", sortable: true, value: (j) => j.counts.failed, render: (j) => <span className={`font-mono ${j.counts.failed ? "text-error" : ""}`}>{j.counts.failed}</span> },
        {
          key: "status",
          header: "Status",
          sortable: true,
          value: (j) => j.status,
          render: (j) => (
            <Badge variant={j.status === "COMPLETED" ? "blue" : j.status === "RUNNING" ? "dark" : j.status === "CANCELLED" || j.status === "FAILED" ? "error" : "warning"}>
              {j.status.toLowerCase()}
            </Badge>
          ),
        },
        {
          key: "started",
          header: "Started",
          sortable: true,
          value: (j) => j.startedAt ?? "",
          render: (j) => <span className="font-mono text-[12px] text-text-muted">{j.startedAt ? new Date(j.startedAt).toLocaleString() : "—"}</span>,
        },
        {
          key: "finished",
          header: "Finished",
          value: (j) => j.finishedAt ?? "",
          render: (j) => <span className="font-mono text-[12px] text-text-muted">{j.finishedAt ? new Date(j.finishedAt).toLocaleString() : "—"}</span>,
        },
      ]}
    />
  );
}
