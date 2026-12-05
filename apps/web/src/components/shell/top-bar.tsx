"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { CalendarClock, Check, CircleHelp, ChevronsUpDown, LogOut, MessageSquare, Search, Settings as SettingsIcon, ShieldCheck, User as UserIcon } from "lucide-react";
import { ResetPreviewItem } from "@sms/ui";
import { can } from "@sms/shared";
import { getApiClient } from "@/lib/api/client";
import { useMe } from "./me-context";
import { useWorkspace } from "./workspace-context";
import { useToast } from "@sms/ui";

const ADMIN_URL = process.env.NEXT_PUBLIC_ADMIN_URL ?? "/admin";

export function TopBar() {
  const { me } = useMe();
  const { workspaces, workspaceId, switchTo } = useWorkspace();
  const toast = useToast();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [wsOpen, setWsOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const wsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setOpen(false);
      if (wsRef.current && !wsRef.current.contains(e.target as Node)) setWsOpen(false);
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  const current = workspaces.find((w) => w.id === workspaceId);

  function formatNumber(e164: string): string {
    const digits = e164.replace("+1", "");
    if (digits.length === 10) return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
    return e164;
  }

  async function signOut() {
    setOpen(false);
    await getApiClient().signOut();
    const bp = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
    router.replace(`${bp}/login`);
  }

  const initials = (me?.displayName ?? "?")
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <header className="flex h-12 items-center gap-4 border-b border-border-1 bg-panel px-5">
      {/* Workspace switcher — hidden when the user has exactly one workspace */}
      {workspaces.length > 1 ? (
        <div className="relative" ref={wsRef}>
          <button
            type="button"
            onClick={() => setWsOpen((v) => !v)}
            className="flex items-center gap-2 rounded-btn border border-border-1 px-2.5 py-1.5 text-left hover:bg-cloud-grey"
            aria-label="Switch workspace"
          >
            <span className="size-2 rounded-full bg-electric-blue" />
            <span>
              <span className="block text-[13px] font-medium leading-4">{current?.name ?? "Workspace"}</span>
              <span className="block font-mono text-[10px] leading-3 text-text-muted">
                {current ? formatNumber(current.number) : ""}
              </span>
            </span>
            <ChevronsUpDown size={13} className="text-text-muted" />
            {current && current.unreadCount ? (
              <span className="min-w-4 rounded-full bg-electric-blue px-1 text-center font-mono text-[9px] leading-4 text-white">
                {current.unreadCount > 9 ? "9+" : current.unreadCount}
              </span>
            ) : null}
          </button>
          {wsOpen ? (
            <div className="absolute left-0 z-50 mt-1 w-72 rounded-bubble border border-border-1 bg-panel py-1">
              {workspaces.map((w) => (
                <button
                  key={w.id}
                  type="button"
                  onClick={async () => {
                    setWsOpen(false);
                    if (w.id !== workspaceId) {
                      await switchTo(w.id);
                      toast("info", `Switched to ${w.name}.`);
                    }
                  }}
                  className="flex w-full items-center gap-2.5 px-3 py-2 text-left hover:bg-cloud-grey"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-medium leading-4">{w.name}</span>
                    <span className="block font-mono text-[11px] leading-4 text-text-muted">{formatNumber(w.number)}</span>
                  </span>
                  {w.unreadCount ? (
                    <span className="min-w-4 rounded-full bg-electric-blue px-1 text-center font-mono text-[9px] leading-4 text-white">
                      {w.unreadCount > 9 ? "9+" : w.unreadCount}
                    </span>
                  ) : null}
                  {w.id === workspaceId ? <Check size={14} className="text-blue-strong" /> : null}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : (
        <span className="text-[14px] font-semibold whitespace-nowrap">Team SMS</span>
      )}

      <div className="relative w-full max-w-md">
        <Search size={14} className="absolute top-2.5 left-3 text-text-muted" />
        <input
          placeholder="Search name, number or username…"
          aria-label="Global search"
          className="h-9 w-full rounded-btn border border-border-1 bg-panel pl-8 pr-3 text-charcoal placeholder:text-text-muted"
        />
      </div>
      <span className="ml-auto inline-flex items-center gap-4 text-[13px] text-text-secondary">
        {can(me?.role ?? "AGENT", "channels.manage") ? (
          <Link href="/channels" className="inline-flex items-center gap-1.5 hover:text-charcoal">
            <MessageSquare size={15} strokeWidth={1.7} /> Channels
          </Link>
        ) : null}
        <Link href="/follow-ups" className="inline-flex items-center gap-1.5 hover:text-charcoal">
          <CalendarClock size={15} strokeWidth={1.7} /> Follow-ups
        </Link>
        <span className="inline-flex items-center gap-1.5">
          <CircleHelp size={16} strokeWidth={1.7} />
          Help
        </span>
      </span>

      <div className="relative" ref={menuRef}>
        <button
          type="button"
          aria-label="User menu"
          onClick={() => setOpen((v) => !v)}
          className="inline-flex size-8 items-center justify-center rounded-full bg-electric-blue/10 text-[12px] font-medium text-blue-strong hover:bg-electric-blue/20"
        >
          {initials}
        </button>

        {open ? (
          <div className="absolute right-0 z-50 mt-2 w-72 rounded-bubble border border-border-1 bg-panel py-2">
            <div className="border-b border-border-1 px-3 pb-2">
              <p className="text-[13px] font-medium">{me?.displayName}</p>
              <p className="text-[12px] text-text-muted">{me?.email}</p>
            </div>

            <div className="border-b border-border-1 px-3 py-2">
              <p className="mb-1.5 font-mono text-[10px] tracking-wide text-text-muted uppercase">
                Dev: view as
              </p>
              <div className="flex items-center gap-1 rounded-btn bg-cloud-grey p-0.5">
                {(["OWNER", "ADMIN", "AGENT"] as const).map((role) => (
                  <button
                    key={role}
                    type="button"
                    onClick={async () => {
                      await getApiClient().devSetRole(role);
                      toast("info", `Dev: now viewing as ${role.toLowerCase()} in this workspace.`);
                      setOpen(false);
                      router.refresh();
                    }}
                    className={`h-7 flex-1 rounded-[5px] text-[12px] font-medium transition-colors ${
                      me?.role === role ? "bg-panel text-charcoal" : "text-text-secondary hover:text-charcoal"
                    }`}
                  >
                    {role.charAt(0) + role.slice(1).toLowerCase()}
                  </button>
                ))}
              </div>
            </div>

            <div className="py-1">
              {can(me?.role ?? "AGENT", "admin.view") ? (
                <a
                  href={ADMIN_URL}
                  onClick={() => setOpen(false)}
                  className="flex items-center gap-2 px-3 py-1.5 text-[13px] hover:bg-cloud-grey"
                >
                  <ShieldCheck size={15} strokeWidth={1.7} /> Admin panel
                </a>
              ) : null}
              <Link
                href="/settings/profile"
                onClick={() => setOpen(false)}
                className="flex items-center gap-2 px-3 py-1.5 text-[13px] hover:bg-cloud-grey"
              >
                <UserIcon size={15} strokeWidth={1.7} /> My profile
              </Link>
              <Link
                href="/settings"
                onClick={() => setOpen(false)}
                className="flex items-center gap-2 px-3 py-1.5 text-[13px] hover:bg-cloud-grey"
              >
                <SettingsIcon size={15} strokeWidth={1.7} /> Settings
              </Link>
              <ResetPreviewItem />
              <button
                type="button"
                onClick={signOut}
                className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[13px] text-error hover:bg-cloud-grey"
              >
                <LogOut size={15} strokeWidth={1.7} /> Sign out
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </header>
  );
}
