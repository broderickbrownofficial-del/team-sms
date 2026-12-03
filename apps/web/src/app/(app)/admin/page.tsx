"use client";

import { ChartColumn, ShieldX } from "lucide-react";
import { can } from "@sms/shared";
import { useMe } from "@/components/shell/me-context";
import { EmptyState } from "@/components/ui/empty-state";

export default function AdminPage() {
  const { me } = useMe();
  if (!me) return null;

  return (
    <section className="rounded-bubble border border-border-1 bg-panel">
      <header className="flex h-12 items-center border-b border-border-1 px-4">
        <h1 className="text-[15px] font-semibold">Admin</h1>
      </header>
      {can(me.role, "admin.view") ? (
        <EmptyState
          icon={ChartColumn}
          title="Coming in a later prompt"
          description="Totals, messages per day, failure reasons, numbers and team tables, recent opt-outs — build step 10."
        />
      ) : (
        <EmptyState
          icon={ShieldX}
          title="Not authorised"
          description="The Admin dashboard is only for the Owner and Admins."
        />
      )}
    </section>
  );
}
