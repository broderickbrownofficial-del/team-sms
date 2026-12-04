"use client";

import { useState } from "react";
import { ShieldX } from "lucide-react";
import { ApiError, getApiClient } from "@/lib/api/client";
import { useMe } from "@/components/shell/me-context";
import { useWorkspace } from "@/components/shell/workspace-context";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";

export default function DeleteWorkspacePage() {
  const { me } = useMe();
  const { workspace } = useWorkspace();
  const toast = useToast();
  const [confirmName, setConfirmName] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!me) return null;

  const isOwner = me.role === "OWNER";

  return (
    <section className="rounded-bubble border border-border-1 bg-panel">
      <header className="flex h-12 items-center border-b border-border-1 px-4">
        <h1 className="text-[15px] font-semibold">Delete workspace</h1>
      </header>

      {!isOwner ? (
        <EmptyState
          icon={ShieldX}
          title="Only the Owner can delete the workspace"
          description="If you want to leave, ask the Owner to remove your login — deleting your own login only removes you, not the workspace."
        />
      ) : (
        <div className="flex max-w-xl flex-col gap-3 p-4">
          <p className="text-[13px] leading-relaxed text-text-secondary">
            Deleting <span className="font-medium text-charcoal">{workspace?.name}</span> removes every conversation,
            contact, list, template, campaign and file in this workspace — permanently. Team members lose access
            immediately. The number can be connected to a new workspace afterwards.
          </p>
          <label className="flex flex-col gap-1 text-[13px] text-text-secondary">
            Type the workspace name to confirm
            <Input value={confirmName} onChange={(e) => setConfirmName(e.target.value)} placeholder={workspace?.name} />
          </label>
          <Button variant="danger" className="self-start" disabled={confirmName !== workspace?.name} onClick={() => setConfirmOpen(true)}>
            Delete workspace…
          </Button>
        </div>
      )}

      <ConfirmDialog
        open={confirmOpen}
        title={`Delete ${workspace?.name ?? ""}?`}
        description="This is permanent. Everything in this workspace — conversations, contacts, lists, templates, campaigns — is removed. In production this also schedules an immediate database backup before deleting, and logs it in the audit trail."
        confirmLabel="Delete workspace"
        danger
        busy={busy}
        onClose={() => setConfirmOpen(false)}
        onConfirm={async () => {
          setBusy(true);
          try {
            await getApiClient().requestWorkspaceDelete(confirmName);
            toast("success", "Deletion requested (mock) — an audit entry was written and nothing was actually deleted.");
            setConfirmOpen(false);
          } catch (e) {
            toast("error", e instanceof ApiError ? e.message : "Could not request deletion.");
          } finally {
            setBusy(false);
          }
        }}
      />
    </section>
  );
}
