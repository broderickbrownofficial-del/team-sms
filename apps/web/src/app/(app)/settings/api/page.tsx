import { KeyRound } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";

export default function ApiSettingsPage() {
  return (
    <section className="rounded-bubble border border-border-1 bg-panel">
      <header className="flex h-12 items-center border-b border-border-1 px-4">
        <h1 className="text-[15px] font-semibold">API</h1>
      </header>
      <EmptyState icon={KeyRound} title="Coming in a later prompt" description="API key (shown once at creation), per-channel keys, disable API." />
    </section>
  );
}
