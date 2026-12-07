"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useState } from "react";
import {
  BarChart3,
  Building2,
  ExternalLink,
  Hash,
  LogOut,
  ScrollText,
  ShieldX,
  Users,
} from "lucide-react";

import { Avatar, ToastProvider, MotionProvider } from "@sms/ui";
import { siteBase } from "@/lib/site-base";
import { getAdminClient } from "../../lib/api";

const TEAM_URL = process.env.NEXT_PUBLIC_TEAM_URL ?? ""; // same origin: the web app rewrites /admin/* here

/** Layout effect on the client (flips cached state before first paint), effect on the server. */
const useIsoLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

function Shell({ children }: { children: React.ReactNode }) {
  const siteRoot = siteBase();
  const pathname = usePathname();
  // First render matches the server (null) — then flip to the remembered
  // session before first paint (no blank flash); getMe() still validates.
  const [me, setMe] = useState<{ displayName: string; email: string; role: string } | null>(null);
  const [checked, setChecked] = useState(false);
  useIsoLayoutEffect(() => {
    const cached = getAdminClient().peekMe();
    if (cached) setMe(cached);
  }, []);

  useEffect(() => {
    // Shares the team app's sign-in session (same origin under /admin).
    getAdminClient()
      .getMe()
      .then((m) => {
        if (!m) {
          // Signed out → the team app's sign-in, then back here.
          window.location.href = `${TEAM_URL}${siteRoot}/login?next=${encodeURIComponent(pathname)}`;
          return;
        }
        if (m.role !== "OWNER" && m.role !== "ADMIN") {
          // Agents never see the admin panel.
          window.location.href = `${TEAM_URL}${siteRoot}/inbox`;
          return;
        }
        setMe(m);
      })
      .catch(() => {
        window.location.href = `${TEAM_URL}${siteRoot}/login?next=${encodeURIComponent(pathname)}`;
      })
      .finally(() => setChecked(true));
  }, [pathname]);

  useEffect(() => {
    const report = (message: string, stack?: string) => {
      fetch("/api/v1/client-errors", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ message, stack, url: location.href, userAgent: navigator.userAgent }),
      }).catch(() => {});
    };
    const onError = (e: ErrorEvent) => report(e.message, e.error?.stack);
    const onRejection = (e: PromiseRejectionEvent) => report(`Unhandled rejection: ${String(e.reason).slice(0, 300)}`, e.reason?.stack);
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);

  if (!me) return null;

  const isOwner = me.role === "OWNER";
  const items = [
    { href: "/dashboard", label: "Dashboard", icon: BarChart3 },
    ...(isOwner ? [{ href: "/workspaces", label: "Workspaces", icon: Building2 }] : []),
    { href: "/team", label: "Team", icon: Users },
    { href: "/numbers", label: "Numbers", icon: Hash },
    { href: "/optouts", label: "Opt-outs", icon: ShieldX },
    { href: "/audit", label: "Audit log", icon: ScrollText },
  ];

  return (
    <div className="min-h-screen bg-cloud-grey">
      <nav aria-label="Admin" className="fixed inset-y-0 left-0 z-30 flex w-[84px] flex-col items-center gap-0.5 bg-deep-black py-3">
        <span className="mb-3 block size-8 rounded-lg bg-electric-blue" aria-label="Admin panel" />
        {items.map((item) => {
          const active = pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              title={item.label}
              aria-current={active ? "page" : undefined}
              className={`flex w-[72px] flex-col items-center gap-0.5 rounded-sidebar py-2 transition-colors ${
                active ? "bg-charcoal text-white" : "text-text-secondary hover:text-white"
              }`}
            >
              <item.icon size={19} strokeWidth={1.7} className={active ? "text-blue-soft" : ""} />
              <span className="text-center text-[10px] leading-3">{item.label}</span>
            </Link>
          );
        })}
        <div className="flex-1" />
        <a
          href={TEAM_URL}
          title="Open team app"
          className="flex w-[72px] flex-col items-center gap-0.5 rounded-sidebar py-2 text-text-secondary transition-colors hover:text-white"
        >
          <ExternalLink size={19} strokeWidth={1.7} />
          <span className="text-center text-[10px] leading-3">Team app</span>
        </a>
        <button
          type="button"
          title="Sign out"
          aria-label="Sign out"
          onClick={async () => {
            await getAdminClient().signOut();
            window.location.href = `${TEAM_URL}${siteRoot}/login`;
          }}
          className="flex w-[72px] flex-col items-center gap-0.5 rounded-sidebar py-2 text-text-secondary transition-colors hover:text-white"
        >
          <LogOut size={19} strokeWidth={1.7} />
          <span className="text-center text-[10px] leading-3">Sign out</span>
        </button>
        <span className="mt-2" title={`${me.displayName} (${me.role.toLowerCase()})`}>
          <Avatar name={me.displayName} size="sm" />
        </span>
      </nav>
      <div className="pl-[84px]">
        <header className="flex h-12 items-center gap-3 border-b border-border-1 bg-panel px-5">
          <span className="text-[14px] font-semibold">Admin panel</span>
          <span className="text-[12px] text-text-muted">{me.displayName} · {me.role.toLowerCase()}</span>
        </header>
        <main className="p-6">{children}</main>
      </div>
    </div>
  );
}

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <ToastProvider>
      <MotionProvider>
        <Shell>{children}</Shell>
      </MotionProvider>
    </ToastProvider>
  );
}
