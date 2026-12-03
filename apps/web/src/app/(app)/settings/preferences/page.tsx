import { SlidersHorizontal } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";

export default function PreferencesPage() {
  return (
    <section className="rounded-bubble border border-border-1 bg-panel">
      <header className="flex h-12 items-center border-b border-border-1 px-4">
        <h1 className="text-[15px] font-semibold">Preferences</h1>
      </header>
      <EmptyState icon={SlidersHorizontal} title="Coming in a later prompt" description="Send on Enter, auto-archive, contact panel default tab, follow-up tags." />
    </section>
  );
}
