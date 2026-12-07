"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Ban, KeyRound, LogOut, UserPlus } from "lucide-react";
import { ApiError, getApiClient } from "@sms/mock";
import { Badge } from "@sms/ui";
import { Button } from "@sms/ui";
import { ConfirmDialog } from "@sms/ui";
import { Input } from "@sms/ui";
import { Modal } from "@sms/ui";
import { Select } from "@sms/ui";
import { useToast } from "@sms/ui";
import { getAdminClient } from "../../../lib/api";

interface MembershipRow {
  user: { id: string; email: string; displayName: string; status: string };
  workspaceId: string;
  workspaceName: string;
  role: string;
  status: string;
  lastSignInAt: string | null;
}

export default function TeamAdminPage() {
  const toast = useToast();
  const [rows, setRows] = useState<MembershipRow[]>([]);
  const [myRole, setMyRole] = useState<string | null>(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState("AGENT");
  const [inviteWs, setInviteWs] = useState("");
  const [workspaces, setWorkspaces] = useState<Array<{ id: string; name: string }>>([]);
  const [confirm, setConfirm] = useState<{ kind: "disable" | "enable" | "reset" | "signout"; row: MembershipRow } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    getAdminClient()
      .listAdminMemberships()
      .then(setRows)
      .catch(() => {});
    getAdminClient()
      .listWorkspaces()
      .then(setWorkspaces)
      .catch(() => {});
    getAdminClient()
      .getMe()
      .then((m) => setMyRole(m?.role ?? null))
      .catch(() => {});
  }, []);

  useEffect(load, [load]);

  // Group by person; ADMIN sees only their workspaces (mock already scopes rows).
  const people = useMemo(() => {
    const map = new Map<string, MembershipRow[]>();
    for (const r of rows) {
      const list = map.get(r.user.id) ?? [];
      list.push(r);
      map.set(r.user.id, list);
    }
    return Array.from(map.entries()).map(([userId, memberships]) => ({
      userId,
      memberships: [...memberships].sort((a, b) => a.workspaceName.localeCompare(b.workspaceName)),
    }));
  }, [rows]);

  function run(fn: () => Promise<void>, success: string): Promise<void> {
    setBusy(true);
    return fn()
      .then(() => {
        toast("success", success);
        load();
      })
      .catch((e) => toast("error", e instanceof ApiError ? e.message : "Something went wrong."))
      .finally(() => setBusy(false));
  }

  const canManage = (row: MembershipRow) => myRole === "OWNER" || row.role === "AGENT";

  return (
    <div className="flex flex-col gap-4">
      <header className="flex items-center justify-between">
        <h1 className="text-[17px] font-semibold">Team</h1>
        <Button variant="primary" size="sm" onClick={() => setInviteOpen(true)}>
          <UserPlus size={13} /> <UserPlusLabel />
        </Button>
      </header>

      <div className="flex flex-col gap-2">
        {people.map((p) => {
          const first = p.memberships[0];
          const disabled = first.user.status === "DISABLED";
          const manageable = p.memberships.some((m) => canManage(m));
          return (
            <section key={p.userId} className="rounded-bubble border border-border-1 bg-panel p-3">
              <div className="flex flex-wrap items-center gap-3">
                <div className="min-w-0">
                  <p className="text-[14px] font-medium">
                    {first.user.displayName} {disabled ? <Badge variant="error">disabled</Badge> : null}
                  </p>
                  <p className="font-mono text-[12px] text-text-muted">{first.user.email}</p>
                </div>
                <span className="ml-auto flex items-center gap-1.5">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={busy || !manageable}
                    onClick={() => setConfirm({ kind: "reset", row: first })}
                  >
                    <KeyRound size={12} /> Reset password
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={busy || !manageable}
                    onClick={() => setConfirm({ kind: "signout", row: first })}
                  >
                    <LogOut size={12} /> Sign out everywhere
                  </Button>
                  <Button
                    variant={disabled ? "secondary" : "danger"}
                    size="sm"
                    disabled={busy || !manageable}
                    onClick={() => setConfirm({ kind: disabled ? "enable" : "disable", row: first })}
                  >
                    <Ban size={12} /> {disabled ? "Enable" : "Disable"}
                  </Button>
                </span>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {p.memberships.map((m) => (
                  <span key={`${m.workspaceId}-${m.role}`} className="flex items-center gap-1.5 rounded-btn bg-cloud-grey px-2 py-1 text-[12px]">
                    {m.workspaceName} <Badge variant={m.role === "OWNER" ? "dark" : m.role === "ADMIN" ? "blue" : "neutral"}>{m.role.toLowerCase()}</Badge>
                  </span>
                ))}
              </div>
            </section>
          );
        })}
      </div>

      {/* Invite */}
      <Modal
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title="Invite to a workspace"
        footer={
          <>
            <Button variant="ghost" onClick={() => setInviteOpen(false)} disabled={busy}>Cancel</Button>
            <Button
              variant="primary"
              disabled={busy || !inviteEmail.trim() || !inviteWs}
              onClick={async () => {
                setBusy(true);
                try {
                  await getAdminClient().inviteAdminUser(inviteEmail, inviteRole as "AGENT" | "ADMIN", inviteWs);
                  toast("success", "Invite sent — they appear in the team list.");
                  setInviteOpen(false);
                  setInviteEmail("");
                  load();
                } catch (e) {
                  toast("error", e instanceof ApiError ? e.message : "Could not invite.");
                } finally {
                  setBusy(false);
                }
              }}
            >
              {busy ? "Sending…" : "Send invite"}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-[13px] text-text-secondary">
            Email
            <Input type="email" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} placeholder="name@example.com" />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-[13px] text-text-secondary">
              Role
              <Select value={inviteRole} onChange={(e) => setInviteRole(e.target.value)} className="text-[13px]">
                <option value="AGENT">Agent</option>
                {myRole === "OWNER" ? <option value="ADMIN">Admin</option> : null}
              </Select>
            </label>
            <label className="flex flex-col gap-1 text-[13px] text-text-secondary">
              Workspace
              <Select value={inviteWs} onChange={(e) => setInviteWs(e.target.value)} className="text-[13px]">
                <option value="" disabled>Choose…</option>
                {workspaces.map((w) => (
                  <option key={w.id} value={w.id}>{w.name}</option>
                ))}
              </Select>
            </label>
          </div>
          {myRole !== "OWNER" ? <p className="text-[12px] text-text-muted">Admins can only invite Agents.</p> : null}
        </div>
      </Modal>

      <ConfirmDialog
        open={confirm !== null}
        title={
          confirm?.kind === "disable" ? "Disable member"
          : confirm?.kind === "enable" ? "Enable member"
          : confirm?.kind === "reset" ? "Reset password"
          : "Sign out everywhere"
        }
        description={
          confirm?.kind === "disable" ? `${confirm.row.user.displayName} loses access to every shared workspace immediately.`
          : confirm?.kind === "enable" ? `${confirm.row.user.displayName} regains access.`
          : confirm?.kind === "reset" ? `Email ${confirm.row.user.displayName} a password reset link.`
          : `End all of ${confirm?.row.user.displayName}'s sessions on every device.`
        }
        confirmLabel={confirm?.kind === "disable" ? "Disable" : confirm?.kind === "enable" ? "Enable" : confirm?.kind === "reset" ? "Reset password" : "Sign out"}
        danger={confirm?.kind === "disable"}
        busy={busy}
        onClose={() => setConfirm(null)}
        onConfirm={() => {
          if (!confirm) return;
          const fn =
            confirm.kind === "disable" ? () => getAdminClient().setAdminUserDisabled(confirm.row.user.id, true)
            : confirm.kind === "enable" ? () => getAdminClient().setAdminUserDisabled(confirm.row.user.id, false)
            : confirm.kind === "reset" ? () => getAdminClient().resetAdminPassword(confirm.row.user.id)
            : () => getAdminClient().signOutAdminEverywhere(confirm.row.user.id);
          run(fn, "Done.").then(() => setConfirm(null));
        }}
      />
    </div>
  );
}

function UserPlusLabel() {
  return <span>Invite</span>;
}
