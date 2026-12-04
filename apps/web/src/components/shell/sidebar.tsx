"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { useMotionPrefs } from "@sms/ui";
import {
  Archive,
  Inbox,
  MessagesSquare,
  PenSquare,
  PhoneCall,
  Send,
  Settings,
  Trash2,
  Users,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { can, type Permission } from "@sms/shared";
import { getApiClient } from "@/lib/api/client";
import { useMe } from "./me-context";

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  permission?: Permission;
  badge?: number;
}

export function Sidebar() {
  const pathname = usePathname();
  const { me } = useMe();
  const { reduced } = useMotionPrefs();
  const osReduced = useReducedMotion() ?? false;
  const animate = !(reduced || osReduced);
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    getApiClient()
      .listConversations()
      .then((r) => setUnread(r.items.reduce((n, c) => n + c.unreadCount, 0)))
      .catch(() => {});
  }, []);

  const items: NavItem[] = [
    { href: "/inbox", label: "Inbox", icon: Inbox, badge: unread },
    { href: "/archive", label: "Archive", icon: Archive },
    { href: "/compose", label: "Compose", icon: PenSquare },
    { href: "/bulk", label: "Bulk messaging", icon: Send, permission: "bulk.send" },
    { href: "/calls", label: "Bulk calling", icon: PhoneCall, permission: "bulk.send" },
    { href: "/auto-actions", label: "Auto actions", icon: Zap, permission: "settings.manage" },
    { href: "/contacts", label: "Contacts", icon: Users },
    { href: "/chat", label: "Internal chat", icon: MessagesSquare },
    { href: "/trash", label: "Trash", icon: Trash2 },
  ];

  return (
    <nav
      aria-label="Main"
      className="fixed inset-y-0 left-0 z-30 flex w-[84px] flex-col items-center gap-0.5 overflow-y-auto bg-deep-black py-3"
    >
      <Link href="/inbox" aria-label="Home" className="mb-3 shrink-0">
        <span className="block size-8 rounded-lg bg-electric-blue" />
      </Link>

      {items.map((item) => {
        if (item.permission && !can(me?.role ?? "AGENT", item.permission)) return null;
        const active = pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            title={item.label}
            aria-current={active ? "page" : undefined}
            className={`relative flex w-[72px] shrink-0 flex-col items-center gap-0.5 rounded-sidebar py-2 transition-colors ${
              active ? "text-white" : "text-text-secondary hover:text-white"
            }`}
          >
            {active && animate ? (
              <motion.span
                layoutId="sidebar-active"
                className="absolute inset-0 rounded-sidebar bg-charcoal"
                transition={{ type: "spring", stiffness: 420, damping: 38 }}
              />
            ) : active ? (
              <span className="absolute inset-0 rounded-sidebar bg-charcoal" />
            ) : null}
            <motion.span
              className="relative"
              whileHover={animate ? { scale: 1.08 } : undefined}
              transition={{ duration: 0.15 }}
            >
              <item.icon size={19} strokeWidth={1.7} className={active ? "text-blue-soft" : ""} />
              {item.badge ? (
                <motion.span
                  key={item.badge}
                  initial={animate ? { scale: 0.8 } : false}
                  animate={{ scale: 1 }}
                  transition={{ type: "spring", stiffness: 500, damping: 26 }}
                  className="absolute -top-1.5 -right-2 min-w-4 rounded-full bg-electric-blue px-1 text-center font-mono text-[9px] leading-4 text-white"
                >
                  {item.badge > 9 ? "9+" : item.badge}
                </motion.span>
              ) : null}
            </motion.span>
            <span className="relative text-center text-[10px] leading-3">{item.label}</span>
          </Link>
        );
      })}

      <div className="flex-1" />

      <Link
        href="/settings"
        title="Settings"
        aria-current={pathname.startsWith("/settings") ? "page" : undefined}
        className={`flex w-[72px] shrink-0 flex-col items-center gap-0.5 rounded-sidebar py-2 transition-colors ${
          pathname.startsWith("/settings") ? "bg-charcoal text-white" : "text-text-secondary hover:text-white"
        }`}
      >
        <Settings size={19} strokeWidth={1.7} className={pathname.startsWith("/settings") ? "text-blue-soft" : ""} />
        <span className="text-center text-[10px] leading-3">Settings</span>
      </Link>

      <Link href="/settings/profile" title="My profile" className="mb-1 mt-2">
        <Avatar me={me} />
      </Link>
    </nav>
  );
}

function Avatar({ me }: { me: ReturnType<typeof useMe>["me"] }) {
  const name = me?.displayName ?? "Team member";
  const initials = name
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  return (
    <span className="inline-flex size-8 items-center justify-center rounded-full bg-electric-blue/10 font-medium text-blue-soft">
      {initials}
    </span>
  );
}
