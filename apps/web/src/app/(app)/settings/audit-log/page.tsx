import { ScrollText } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";

export default function AuditLogPage() {
  return (
    <section className="rounded-bubble border border-border-1 bg-panel">
      <header className="flex h-12 items-center border-b border-border-1 px-4">
        <h1 className="text-[15px] font-semibold">Audit log</h1>
      </header>
      <EmptyState icon={ScrollText} title="Coming in a later prompt" description="Sign-ins, invites, role changes, channel changes, exports, bulk sends, deletions." />
    </section>
  );
}
