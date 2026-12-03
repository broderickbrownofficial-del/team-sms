import { ShieldCheck } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";

export default function AdminPanelPage() {
  return (
    <section className="rounded-bubble border border-border-1 bg-panel">
      <header className="flex h-12 items-center border-b border-border-1 px-4">
        <h1 className="text-[15px] font-semibold">Admin panel</h1>
      </header>
      <EmptyState
        icon={ShieldCheck}
        title="Arrives in F8b"
        description="Creating workspaces, managing members across workspaces and global settings live in the separate admin panel."
      />
    </section>
  );
}
