"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { CircleHelp, LogOut, Search, Settings as SettingsIcon, User as UserIcon } from "lucide-react";
import type { Role } from "@sms/shared";
import { getApiClient } from "@/lib/api/client";
import { useMe } from "./me-context";
import { useToast } from "@/components/ui/toast";

const ROLES: Role[] = ["OWNER", "ADMIN", "AGENT"];

export function TopBar() {
  const { me, setRole } = useMe();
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

  async function signOut() {
    setOpen(false);
    await getApiClient().signOut();
    router.replace("/login");
  }

  async function switchRole(role: Role) {
    await setRole(role);
    toast("info", `Dev: now viewing as ${role.toLowerCase()}.`);
  }

  const initials = (me?.displayName ?? "?")
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <header className="flex h-12 items-center gap-4 border-b border-border-1 bg-panel px-5">
      <span className="text-[14px] font-semibold whitespace-nowrap">Team SMS</span>
      <div className="relative w-full max-w-md">
        <Search size={14} className="absolute top-2.5 left-3 text-text-muted" />
        <input
          placeholder="Search name, number or username…"
          aria-label="Global search"
          className="h-9 w-full rounded-btn border border-border-1 bg-panel pl-8 pr-3 text-charcoal placeholder:text-text-muted"
        />
      </div>
      <span className="ml-auto inline-flex items-center gap-1.5 text-[13px] text-text-secondary">
        <CircleHelp size={16} strokeWidth={1.7} />
        Help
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
                {ROLES.map((role) => (
                  <button
                    key={role}
                    type="button"
                    onClick={() => switchRole(role)}
                    className={`h-7 flex-1 rounded-[5px] text-[12px] font-medium transition-colors ${
                      me?.role === role
                        ? "bg-panel text-charcoal"
                        : "text-text-secondary hover:text-charcoal"
                    }`}
                  >
                    {role.charAt(0) + role.slice(1).toLowerCase()}
                  </button>
                ))}
              </div>
            </div>

            <div className="py-1">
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
