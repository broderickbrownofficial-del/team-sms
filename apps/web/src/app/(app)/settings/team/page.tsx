"use client";

import { useCallback, useEffect, useState } from "react";
import { Ban, KeyRound, LogOut, RotateCcw, Send, Shield, ShieldX, UserPlus, X } from "lucide-react";
import { can, type Invite, type Membership, type Role } from "@sms/shared";
import { ApiError, getApiClient } from "@/lib/api/client";
import { useMe } from "@/components/shell/me-context";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DataTable } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { Tabs } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";

function dateCell(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString(undefined, {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

interface Confirm {
  title: string;
  description: string;
  confirmLabel: string;
  danger?: boolean;
  action: () => Promise<void>;
}

export default function TeamPage() {
  const { me } = useMe();
  const toast = useToast();
  const [tab, setTab] = useState("members");
  const [members, setMembers] = useState<Membership[]>([]);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [roleTarget, setRoleTarget] = useState<Membership | null>(null);
  const [confirmState, setConfirmState] = useState<Confirm | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    getApiClient()
      .listTeam()
      .then(setMembers)
      .catch(() => toast("error", "Could not load members (mock error)."));
    getApiClient()
      .listInvites()
      .then(setInvites)
      .catch(() => toast("error", "Could not load invites (mock error)."));
  }, [toast]);

  useEffect(load, [load]);

  const run = useCallback(
    (action: () => Promise<void>, success?: string) => {
      setBusy(true);
      action()
        .then(() => {
          if (success) toast("success", success);
          load();
        })
        .catch((e) => toast("error", e instanceof ApiError ? e.message : "Something went wrong."))
        .finally(() => setBusy(false));
    },
    [load, toast],
  );

  if (!me) return null;

  if (!can(me.role, "team.manage")) {
    return (
      <section className="rounded-bubble border border-border-1 bg-panel">
        <EmptyState
          icon={ShieldX}
          title="Not authorised"
          description="Team management is for the Owner and Admins. Ask them if you need a change."
        />
      </section>
    );
  }

  const isOwner = me.role === "OWNER";
  /** Admins manage Agents; only the Owner manages Admins (and the Owner). */
  const canManageRow = (role: Role) => isOwner || role === "AGENT";

  function ask(action: () => Promise<void>, title: string, description: string, confirmLabel: string, danger = false) {
    setConfirmState({ action, title, description, confirmLabel, danger });
  }

  return (
    <section className="rounded-bubble border border-border-1 bg-panel">
      <header className="flex h-12 items-center justify-between border-b border-border-1 px-4">
        <h1 className="text-[15px] font-semibold">Team</h1>
        <Button variant="primary" size="sm" onClick={() => setInviteOpen(true)}>
          <UserPlus size={14} /> Invite
        </Button>
      </header>

      <div className="p-4">
        <Tabs
          tabs={[
            { id: "members", label: `Members (${members.length})` },
            { id: "invites", label: `Invites (${invites.length})` },
          ]}
          active={tab}
          onChange={setTab}
        />

        <div className="pt-4">
          {tab === "members" ? (
            <DataTable
              rows={members}
              rowKey={(m) => m.user.id}
              pageSize={8}
              emptyMessage="No members."
              columns={[
                {
                  key: "name",
                  header: "Member",
                  sortable: true,
                  value: (m) => m.user.displayName,
                  render: (m) => (
                    <span className="flex items-center gap-2.5">
                      <Avatar name={m.user.displayName} size="sm" />
                      <span>
                        <span className="block leading-4">{m.user.displayName}</span>
                        <span className="block text-[12px] text-text-muted">{m.user.email}</span>
                      </span>
                    </span>
                  ),
                },
                {
                  key: "role",
                  header: "Role",
                  sortable: true,
                  value: (m) => m.role,
                  render: (m) => (
                    <Badge variant={m.role === "OWNER" ? "dark" : m.role === "ADMIN" ? "blue" : "neutral"}>
                      {m.role.toLowerCase()}
                    </Badge>
                  ),
                },
                {
                  key: "status",
                  header: "Status",
                  sortable: true,
                  value: (m) => m.status,
                  render: (m) => (
                    <Badge variant={m.status === "ACTIVE" ? "blue" : "error"}>
                      {m.status === "ACTIVE" ? "active" : "disabled"}
                    </Badge>
                  ),
                },
                {
                  key: "last",
                  header: "Last sign-in",
                  sortable: true,
                  value: (m) => m.lastSignInAt ?? "",
                  render: (m) => <span className="font-mono text-[12px]">{dateCell(m.lastSignInAt)}</span>,
                },
                {
                  key: "actions",
                  header: "",
                  align: "right",
                  render: (m) => {
                    if (!canManageRow(m.role)) return null;
                    const self = m.user.id === me.id;
                    return (
                      <span className="flex items-center justify-end gap-1">
                        <IconButton
                          label="Reset password"
                          disabled={busy}
                          onClick={() =>
                            ask(
                              () => getApiClient().resetMemberPassword(m.user.id),
                              "Reset password",
                              `Email ${m.user.displayName} a password reset link? They stay signed in until they change it.`,
                              "Reset password",
                            )
                          }
                        >
                          <KeyRound size={15} />
                        </IconButton>
                        <IconButton
                          label="Sign out everywhere"
                          disabled={busy}
                          onClick={() =>
                            ask(
                              () => getApiClient().signOutMemberEverywhere(m.user.id),
                              "Sign out everywhere",
                              `End all of ${m.user.displayName}'s sessions on every device? They will need to sign in again.`,
                              "Sign out",
                            )
                          }
                        >
                          <LogOut size={15} />
                        </IconButton>
                        {!self ? (
                          <>
                            <IconButton label="Change role" disabled={busy} onClick={() => setRoleTarget(m)}>
                              <Shield size={15} />
                            </IconButton>
                            <IconButton
                              label={m.status === "ACTIVE" ? "Disable" : "Enable"}
                              disabled={busy}
                              onClick={() =>
                                m.status === "ACTIVE"
                                  ? ask(
                                      () => getApiClient().setMemberDisabled(m.user.id, true),
                                      "Disable member",
                                      `${m.user.displayName} loses access immediately. You can enable them again later.`,
                                      "Disable",
                                      true,
                                    )
                                  : ask(
                                      () => getApiClient().setMemberDisabled(m.user.id, false),
                                      "Enable member",
                                      `${m.user.displayName} regains access.`,
                                      "Enable",
                                    )
                              }
                            >
                              {m.status === "ACTIVE" ? <Ban size={15} /> : <RotateCcw size={15} />}
                            </IconButton>
                          </>
                        ) : null}
                      </span>
                    );
                  },
                },
              ]}
            />
          ) : (
            <DataTable
              rows={invites}
              rowKey={(i) => i.id}
              pageSize={8}
              emptyMessage="No pending invites."
              columns={[
                {
                  key: "email",
                  header: "Email",
                  sortable: true,
                  value: (i) => i.email,
                  render: (i) => <span className="font-mono text-[12px]">{i.email}</span>,
                },
                {
                  key: "role",
                  header: "Role",
                  sortable: true,
                  value: (i) => i.role,
                  render: (i) => (
                    <Badge variant={i.role === "ADMIN" ? "blue" : "neutral"}>{i.role.toLowerCase()}</Badge>
                  ),
                },
                {
                  key: "expires",
                  header: "Expires",
                  sortable: true,
                  value: (i) => i.expiresAt,
                  render: (i) => <span className="font-mono text-[12px]">{dateCell(i.expiresAt)}</span>,
                },
                {
                  key: "invitedby",
                  header: "Invited by",
                  value: (i) =>
                    members.find((m) => m.user.id === i.invitedByUserId)?.user.displayName ?? "—",
                },
                {
                  key: "actions",
                  header: "",
                  align: "right",
                  render: (i) => {
                    if (!canManageRow(i.role)) return null;
                    return (
                      <span className="flex items-center justify-end gap-1">
                        <IconButton
                          label="Resend invite"
                          disabled={busy}
                          onClick={() =>
                            run(
                              () => getApiClient().resendInvite(i.id),
                              `Invite re-sent to ${i.email}.`,
                            )
                          }
                        >
                          <Send size={15} />
                        </IconButton>
                        <IconButton
                          label="Cancel invite"
                          disabled={busy}
                          onClick={() =>
                            ask(
                              () => getApiClient().cancelInvite(i.id),
                              "Cancel invite",
                              `${i.email} will not be able to use this link. You can invite them again later.`,
                              "Cancel invite",
                              true,
                            )
                          }
                        >
                          <X size={15} />
                        </IconButton>
                      </span>
                    );
                  },
                },
              ]}
            />
          )}
        </div>
      </div>

      <InviteModal
        open={inviteOpen}
        isOwner={isOwner}
        busy={busy}
        onClose={() => setInviteOpen(false)}
        onInvite={(email, role) => {
          setBusy(true);
          getApiClient()
            .inviteMember(email, role)
            .then(() => {
              setInviteOpen(false);
              toast("success", `Invite emailed to ${email} (valid 48 hours).`);
              load();
            })
            .catch((e) => toast("error", e instanceof ApiError ? e.message : "Could not send invite."))
            .finally(() => setBusy(false));
        }}
      />

      <RoleModal
        target={roleTarget}
        isOwner={isOwner}
        busy={busy}
        onClose={() => setRoleTarget(null)}
        onConfirm={(target, role) =>
          ask(
            () => getApiClient().changeMemberRole(target.user.id, role),
            "Change role",
            `${target.user.displayName} becomes ${role.toLowerCase()}${role === "ADMIN" ? " — Admins manage the team, channels and campaigns." : "."}`,
            "Change role",
          )
        }
      />

      <ConfirmDialog
        open={confirmState !== null}
        title={confirmState?.title ?? ""}
        description={confirmState?.description ?? ""}
        confirmLabel={confirmState?.confirmLabel}
        danger={confirmState?.danger}
        busy={busy}
        onClose={() => {
          setConfirmState(null);
          setRoleTarget(null);
        }}
        onConfirm={() => {
          if (!confirmState) return;
          setBusy(true);
          confirmState
            .action()
            .then(() => {
              setConfirmState(null);
              setRoleTarget(null);
              load();
            })
            .catch((e) => toast("error", e instanceof ApiError ? e.message : "Something went wrong."))
            .finally(() => setBusy(false));
        }}
      />
    </section>
  );
}

function InviteModal({
  open,
  isOwner,
  busy,
  onClose,
  onInvite,
}: {
  open: boolean;
  isOwner: boolean;
  busy: boolean;
  onClose: () => void;
  onInvite: (email: string, role: Role) => void;
}) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("AGENT");

  useEffect(() => {
    if (open) {
      setEmail("");
      setRole("AGENT");
    }
  }, [open]);

  const roles: Role[] = isOwner ? ["AGENT", "ADMIN"] : ["AGENT"];

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Invite to Team SMS"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" disabled={busy || !email.trim()} onClick={() => onInvite(email, role)}>
            {busy ? "Sending…" : "Send invite"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <p className="text-[13px] leading-relaxed text-text-secondary">
          They get a one-time link by email, valid for 48 hours. Nobody can sign up on their own.
        </p>
        <label className="flex flex-col gap-1 text-[13px] text-text-secondary">
          Email
          <Input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@example.com"
          />
        </label>
        <label className="flex flex-col gap-1 text-[13px] text-text-secondary">
          Role
          <Select value={role} onChange={(e) => setRole(e.target.value as Role)}>
            {roles.map((r) => (
              <option key={r} value={r}>
                {r === "AGENT"
                  ? "Agent — inbox, compose, contacts"
                  : "Admin — everything except Owner actions"}
              </option>
            ))}
          </Select>
        </label>
        {!isOwner ? <p className="text-[12px] text-text-muted">Only the Owner can invite Admins.</p> : null}
      </div>
    </Modal>
  );
}

function RoleModal({
  target,
  isOwner,
  busy,
  onClose,
  onConfirm,
}: {
  target: Membership | null;
  isOwner: boolean;
  busy: boolean;
  onClose: () => void;
  onConfirm: (target: Membership, role: Role) => void;
}) {
  const [role, setRole] = useState<Role>("AGENT");

  useEffect(() => {
    if (target) setRole(target.role);
  }, [target]);

  const roles: Role[] = isOwner ? ["AGENT", "ADMIN"] : ["AGENT"];
  const isSelfRole = target?.role === "OWNER";

  return (
    <Modal
      open={target !== null}
      onClose={onClose}
      title={`Change role — ${target?.user.displayName ?? ""}`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="primary"
            disabled={busy || !target || role === target.role}
            onClick={() => target && onConfirm(target, role)}
          >
            {busy ? "Working…" : "Change role"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <label className="flex flex-col gap-1 text-[13px] text-text-secondary">
          New role
          <Select value={role} onChange={(e) => setRole(e.target.value as Role)} disabled={isSelfRole}>
            {roles.map((r) => (
              <option key={r} value={r}>
                {r === "OWNER"
                  ? "Owner — everything, manages Admins"
                  : r === "ADMIN"
                    ? "Admin — team, channels, campaigns"
                    : "Agent — inbox, compose, contacts"}
              </option>
            ))}
          </Select>
        </label>
        {!isOwner ? <p className="text-[12px] text-text-muted">Only the Owner can manage Admins.</p> : null}
        {isSelfRole ? <p className="text-[12px] text-text-muted">The Owner role cannot be changed here.</p> : null}
      </div>
    </Modal>
  );
}
