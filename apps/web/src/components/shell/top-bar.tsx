"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { CalendarClock, CircleHelp, LogOut, MessageSquare, Search, Settings as SettingsIcon, ShieldCheck, User as UserIcon } from "lucide-react";
import { ResetPreviewItem } from "@sms/ui";
import { can } from "@sms/shared";
import { getClient } from "@/lib/api/client";
import { useMe } from "./me-context";
import { useWorkspace } from "./workspace-context";
import { useToast } from "@sms/ui";

const ADMIN_URL = process.env.NEXT_PUBLIC_ADMIN_URL ?? "/admin";

export function TopBar() {
  const { me } = useMe();
  const { workspaces } = useWorkspace();
  const toast = useToast();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  const current = workspaces[0] ?? null;

  function formatNumber(e164: string): string {
    const digits = e164.replace("+1", "");
    if (digits.length === 10) return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
    return e164;
  }

  async function signOut() {
    setOpen(false);
    await getClient("auth").signOut();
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
      {/* Private by default: the signed-in workspace's name and number only —
          one login, one workspace, no switcher. */}
      <span className="inline-flex items-center gap-2 whitespace-nowrap">
        <span className="size-2 rounded-full bg-electric-blue" />
        <span>
          <span className="block text-[13px] font-medium leading-4">{current?.name ?? "Workspace"}</span>
          <span className="block font-mono text-[10px] leading-3 text-text-muted">
            {current ? formatNumber(current.number) : ""}
          </span>
        </span>
      </span>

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

            {process.env.NODE_ENV !== "production" ? (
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
                        await getClient("auth").devSetRole(role);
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
            ) : null}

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
