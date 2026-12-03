import { Building2 } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";

export default function BusinessProfilePage() {
  return (
    <section className="rounded-bubble border border-border-1 bg-panel">
      <header className="flex h-12 items-center border-b border-border-1 px-4">
        <h1 className="text-[15px] font-semibold">Business profile</h1>
      </header>
      <EmptyState icon={Building2} title="Coming in a later prompt" description="Business name and the workspace timezone (Asia/Karachi)." />
    </section>
  );
}
