import { Bell } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";

export default function NotificationsPage() {
  return (
    <section className="rounded-bubble border border-border-1 bg-panel">
      <header className="flex h-12 items-center border-b border-border-1 px-4">
        <h1 className="text-[15px] font-semibold">Notifications</h1>
      </header>
      <EmptyState icon={Bell} title="Coming in a later prompt" description="Browser push and the daily performance + bulk-job emails." />
    </section>
  );
}
