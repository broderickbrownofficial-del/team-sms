"use client";

import { useCallback, useEffect, useState } from "react";
import { Plus } from "lucide-react";
import type { Workspace, WorkspaceProvider } from "@sms/shared";
import { ApiError, getApiClient } from "@sms/mock";
import { Badge } from "@sms/ui";
import { Button } from "@sms/ui";
import { ConfirmDialog } from "@sms/ui";
import { Input } from "@sms/ui";
import { Modal } from "@sms/ui";
import { Select } from "@sms/ui";
import { useToast } from "@sms/ui";
import { getAdminClient } from "../../../lib/api";

const PROVIDERS: WorkspaceProvider[] = ["TWILIO", "TELNYX", "SIGNALHOUSE"];

interface MembershipRow {
  user: { id: string; email: string; displayName: string; status: string };
  workspaceId: string;
  workspaceName: string;
  role: string;
  status: string;
  lastSignInAt: string | null;
}

export default function WorkspacesPage() {
  const toast = useToast();
  const [role, setRole] = useState<string | null>(null);
  const [workspaces, setWorkspaces] = useState<Array<Omit<Workspace, "number"> & { unreadCount?: number }>>([]);
  const [memberships, setMemberships] = useState<MembershipRow[]>([]);
  const [messages30, setMessages30] = useState<Record<string, number>>({});
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [newProvider, setNewProvider] = useState<WorkspaceProvider>("TWILIO");
  const [newNumber, setNewNumber] = useState("");
  const [bulkEdit, setBulkEdit] = useState<Workspace | null>(null);
  const [bulkSid, setBulkSid] = useState("");
  const [memberEdit, setMemberEdit] = useState<Workspace | null>(null);
  const [addEmail, setAddEmail] = useState("");
  const [addRole, setAddRole] = useState("AGENT");
  const [removing, setRemoving] = useState<MembershipRow | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    // Counts only — no sending numbers in the admin panel.
    getAdminClient()
      .listWorkspacesAdmin()
      .then(setWorkspaces)
      .catch(() => {});
    getAdminClient()
      .listAdminMemberships()
      .then(setMemberships)
      .catch(() => {});
    getAdminClient()
      .getAdminOverview(30, "all")
      .then((s) => {
        const map: Record<string, number> = {};
        for (const n of s.numbers) map[n.workspaceId] = n.sent;
        setMessages30(map);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    getAdminClient()
      .getMe()
      .then((m) => setRole(m?.role ?? null))
      .catch(() => setRole(null));
    load();
  }, [load]);

  if (role && role !== "OWNER") {
    return (
      <div className="rounded-bubble border border-border-1 bg-panel">
        <header className="flex h-12 items-center border-b border-border-1 px-4">
          <h1 className="text-[15px] font-semibold">Workspaces</h1>
        </header>
        <p className="p-4 text-[13px] text-text-secondary">
          Only the Owner creates workspaces and manages who is in them. You can see your workspaces on the
          Dashboard, Team and Numbers pages.
        </p>
      </div>
    );
  }

  function run(fn: () => Promise<void>, success: string) {
    setBusy(true);
    fn()
      .then(() => {
        toast("success", success);
        load();
      })
      .catch((e) => toast("error", e instanceof ApiError ? e.message : "Something went wrong."))
      .finally(() => setBusy(false));
  }

  return (
    <div className="flex flex-col gap-4">
      <header className="flex items-center justify-between">
        <h1 className="text-[17px] font-semibold">Workspaces</h1>
        <Button variant="primary" size="sm" onClick={() => setCreating(true)}>
          <Plus size={13} /> New workspace
        </Button>
      </header>

      <div className="flex flex-col gap-3">
        {workspaces.map((w) => {
          const members = memberships.filter((m) => m.workspaceId === w.id);
          return (
            <section key={w.id} className="rounded-bubble border border-border-1 bg-panel">
              <header className="flex flex-wrap items-center gap-3 border-b border-border-1 px-4 py-3">
                <div>
                  <p className="text-[14px] font-medium">{w.name}</p>
                  <p className="text-[12px] text-text-muted">1 sending number · private to its members</p>
                </div>
                <Badge variant="blue">{w.provider.toLowerCase()}</Badge>
                <Badge variant={w.registrationStatus === "VERIFIED" ? "blue" : "warning"}>{w.registrationStatus.toLowerCase()}</Badge>
                {w.bulkService ? <Badge variant="dark">bulk: {w.bulkService.slice(0, 10)}…</Badge> : <Badge>no bulk service</Badge>}
                <span className="ml-auto font-mono text-[12px] text-text-muted">
                  {members.length} member{members.length === 1 ? "" : "s"} · {messages30[w.id] ?? 0} messages / 30 days
                </span>
              </header>
              <div className="flex flex-wrap items-center gap-2 px-4 py-3">
                <Button variant="secondary" size="sm" onClick={() => { setBulkEdit(w as Workspace); setBulkSid((w as Workspace).bulkService ?? ""); }}>
                  {w.bulkService ? "Change bulk service" : "Connect bulk service"}
                </Button>
                <Button variant="secondary" size="sm" onClick={() => setMemberEdit(w as Workspace)}>
                  Add / remove members
                </Button>
              </div>
              {members.length > 0 ? (
                <div className="flex flex-wrap gap-1.5 border-t border-border-2 px-4 py-2.5">
                  {members.map((m) => (
                    <span key={`${m.workspaceId}-${m.user.id}`} className="flex items-center gap-1.5 rounded-btn bg-cloud-grey px-2 py-1 text-[12px]">
                      {m.user.displayName} <Badge variant={m.role === "OWNER" ? "dark" : m.role === "ADMIN" ? "blue" : "neutral"}>{m.role.toLowerCase()}</Badge>
                      {m.role !== "OWNER" ? (
                        <button
                          type="button"
                          aria-label={`Remove ${m.user.displayName}`}
                          className="text-text-muted hover:text-error"
                          onClick={() => setRemoving(m)}
                        >
                          ✕
                        </button>
                      ) : null}
                    </span>
                  ))}
                </div>
              ) : null}
            </section>
          );
        })}
      </div>

      {/* New workspace */}
      <Modal
        open={creating}
        onClose={() => setCreating(false)}
        title="New workspace"
        footer={
          <>
            <Button variant="ghost" onClick={() => setCreating(false)} disabled={busy}>Cancel</Button>
            <Button
              variant="primary"
              disabled={busy || !newName.trim() || !newNumber.trim()}
              onClick={async () => {
                setBusy(true);
                try {
                  await getAdminClient().createWorkspaceAdmin(newName, newProvider, newNumber);
                  toast("success", "Workspace created.");
                  setCreating(false);
                  setNewName("");
                  setNewNumber("");
                  load();
                } catch (e) {
                  toast("error", e instanceof ApiError ? e.message : "Could not create.");
                } finally {
                  setBusy(false);
                }
              }}
            >
              {busy ? "Creating…" : "Create workspace"}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-[13px] text-text-secondary">
            Name
            <Input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="877-691-4284 Textla HQ" />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-[13px] text-text-secondary">
              Provider
              <Select value={newProvider} onChange={(e) => setNewProvider(e.target.value as WorkspaceProvider)} className="text-[13px]">
                {PROVIDERS.map((p) => (
                  <option key={p} value={p}>{p.charAt(0) + p.slice(1).toLowerCase()}</option>
                ))}
              </Select>
            </label>
            <label className="flex flex-col gap-1 text-[13px] text-text-secondary">
              Connect number (E.164)
              <Input value={newNumber} onChange={(e) => setNewNumber(e.target.value)} placeholder="+18776914284" className="font-mono" />
            </label>
          </div>
        </div>
      </Modal>

      {/* Bulk service */}
      <Modal
        open={bulkEdit !== null}
        onClose={() => setBulkEdit(null)}
        title={`Bulk service — ${bulkEdit?.name ?? ""}`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setBulkEdit(null)} disabled={busy}>Cancel</Button>
            <Button
              variant="primary"
              disabled={busy}
              onClick={async () => {
                if (!bulkEdit) return;
                await run(() => getAdminClient().setWorkspaceBulkServiceAdmin(bulkEdit.id, bulkSid), "Bulk service saved.");
                setBulkEdit(null);
              }}
            >
              {busy ? "Saving…" : "Save"}
            </Button>
          </>
        }
      >
        <label className="flex flex-col gap-1 text-[13px] text-text-secondary">
          Twilio Messaging Service SID
          <Input value={bulkSid} onChange={(e) => setBulkSid(e.target.value)} placeholder="MG…" className="font-mono" />
        </label>
        <p className="mt-2 text-[12px] text-text-muted">Leave empty to remove. Used only by Bulk messaging in that workspace.</p>
      </Modal>

      {/* Members */}
      <Modal
        open={memberEdit !== null}
        onClose={() => setMemberEdit(null)}
        title={`Members — ${memberEdit?.name ?? ""}`}
        footer={<Button variant="secondary" onClick={() => setMemberEdit(null)}>Close</Button>}
      >
        <div className="flex flex-col gap-3">
          <div className="flex items-end gap-2">
            <label className="flex-1 text-[13px] text-text-secondary">
              Add by email
              <Input value={addEmail} onChange={(e) => setAddEmail(e.target.value)} placeholder="name@example.com" className="text-[13px]" />
            </label>
            <label className="w-32 text-[13px] text-text-secondary">
              Role
              <Select value={addRole} onChange={(e) => setAddRole(e.target.value)} className="text-[13px]">
                <option value="AGENT">Agent</option>
                <option value="ADMIN">Admin</option>
              </Select>
            </label>
            <Button
              variant="primary"
              size="sm"
              disabled={busy || !addEmail.trim()}
              onClick={async () => {
                if (!memberEdit) return;
                await run(() => getAdminClient().addMemberToWorkspace(memberEdit.id, addEmail, addRole as "AGENT" | "ADMIN"), "Member added.");
                setAddEmail("");
              }}
            >
              Add
            </Button>
          </div>
          <div className="flex flex-col gap-1">
            {memberEdit
              ? memberships
                  .filter((m) => m.workspaceId === memberEdit.id)
                  .map((m) => (
                    <div key={m.user.id} className="flex items-center gap-2 rounded-btn bg-cloud-grey px-2.5 py-1.5 text-[13px]">
                      <span className="flex-1">{m.user.displayName} <span className="text-text-muted">{m.user.email}</span></span>
                      <Select
                        value={m.role}
                        disabled={m.role === "OWNER"}
                        className="w-28 text-[12px]"
                        onChange={(e) =>
                          run(() => changeRole(m.user.id, memberEdit.id, e.target.value as "AGENT" | "ADMIN"), "Role updated.")
                        }
                      >
                        <option value="AGENT">Agent</option>
                        <option value="ADMIN">Admin</option>
                        <option value="OWNER">Owner</option>
                      </Select>
                    </div>
                  ))
              : null}
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={removing !== null}
        title="Remove from workspace"
        description={`${removing?.user.displayName ?? ""} loses access to ${removing?.workspaceName ?? ""} immediately. They stay a member of their other workspaces.`}
        confirmLabel="Remove"
        danger
        busy={busy}
        onClose={() => setRemoving(null)}
        onConfirm={async () => {
          if (removing) {
            await run(() => getAdminClient().removeMemberFromWorkspace(removing.workspaceId, removing.user.id), "Member removed.");
          }
          setRemoving(null);
        }}
      />
    </div>
  );
}

async function changeRole(userId: string, workspaceId: string, role: "AGENT" | "ADMIN" | "OWNER"): Promise<void> {
  // Small helper: the mock exposes member role changes via add/remove; role
  // changes go through the same membership primitives (remove + add).
  await getAdminClient().removeMemberFromWorkspace(workspaceId, userId);
  const user = await findEmail(userId);
  await getAdminClient().addMemberToWorkspace(workspaceId, user, role as "AGENT" | "ADMIN");
}

async function findEmail(userId: string): Promise<string> {
  const rows = await getAdminClient().listAdminMemberships();
  return rows.find((r) => r.user.id === userId)?.user.email ?? "";
}
