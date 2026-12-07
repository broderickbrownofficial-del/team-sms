"use client";

import { useEffect, useState } from "react";

import { useToast } from "@sms/ui";
import { getAdminClient } from "../../../lib/api";

interface OptOutRow {
  workspaceId: string;
  workspaceName: string;
  count: number;
}

export default function OptOutsPage() {
  const toast = useToast();
  const [rows, setRows] = useState<OptOutRow[]>([]);

  useEffect(() => {
    getAdminClient()
      .listOptOuts()
      .then(setRows)
      .catch(() => toast("error", "Could not load opt-out counts."));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Privacy: the admin panel shows COUNTS only — never customer numbers,
  // names or the text they replied with (docs/SPEC.md › Workspaces).
  return (
    <div className="flex flex-col gap-4">
      <header>
        <h1 className="text-[17px] font-semibold">Opt-outs</h1>
        <p className="text-[13px] text-text-secondary">
          Counts per workspace. The individual numbers live in each workspace&apos;s own Contacts — the admin panel
          never shows them.
        </p>
      </header>

      <section className="rounded-bubble border border-border-1 bg-panel p-4">
        <h2 className="mb-3 text-[13px] font-semibold">Opt-outs by workspace</h2>
        <div className="flex flex-col">
          {rows.length === 0 ? (
            <p className="px-3 py-6 text-center text-[13px] text-text-muted">No workspaces yet.</p>
          ) : (
            rows.map((r) => (
              <div key={r.workspaceId} className="flex items-center gap-3 border-b border-border-2 py-2 text-[13px] last:border-0">
                <span className="font-medium">{r.workspaceName}</span>
                <span className="ml-auto font-mono text-[13px]">{r.count.toLocaleString()}</span>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
