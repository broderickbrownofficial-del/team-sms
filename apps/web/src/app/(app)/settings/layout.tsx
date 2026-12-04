"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { can } from "@sms/shared";
import { useMe } from "@/components/shell/me-context";

const NAV = [
  { href: "/settings/business-profile", label: "Business profile" },
  { href: "/settings/profile", label: "My profile" },
  { href: "/settings/preferences", label: "Preferences" },
  { href: "/settings/notifications", label: "Notifications" },
  { href: "/settings/number", label: "Number & bulk service" },
  { href: "/settings/other-channels", label: "Other channels" },
  { href: "/settings/team", label: "Team", permission: "team.manage" as const },
  { href: "/settings/api", label: "API" },
  { href: "/settings/webhooks", label: "Webhooks" },
  { href: "/settings/audit-log", label: "Audit log", permission: "audit.view" as const },
  { href: "/settings/delete-account", label: "Delete workspace", permission: "workspace.delete" as const },
];

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { me } = useMe();

  return (
    <div className="flex items-start gap-6">
      <nav aria-label="Settings" className="sticky top-6 flex w-52 shrink-0 flex-col gap-0.5">
        {NAV.map((item) => {
          if (item.permission && !can(me?.role ?? "AGENT", item.permission)) return null;
          const active = pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`rounded-btn px-3 py-2 text-[13px] transition-colors ${
                active ? "bg-panel font-medium text-charcoal" : "text-text-secondary hover:bg-border-2"
              }`}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
