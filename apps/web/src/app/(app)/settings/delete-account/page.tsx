import { Trash2 } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";

export default function DeleteAccountPage() {
  return (
    <section className="rounded-bubble border border-border-1 bg-panel">
      <header className="flex h-12 items-center border-b border-border-1 px-4">
        <h1 className="text-[15px] font-semibold">Delete account</h1>
      </header>
      <EmptyState icon={Trash2} title="Coming in a later prompt" description="The Owner deletes the whole workspace; others remove only their own login." />
    </section>
  );
}
