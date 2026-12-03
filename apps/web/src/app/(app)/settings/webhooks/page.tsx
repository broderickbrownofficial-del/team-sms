import { Webhook } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";

export default function WebhooksSettingsPage() {
  return (
    <section className="rounded-bubble border border-border-1 bg-panel">
      <header className="flex h-12 items-center border-b border-border-1 px-4">
        <h1 className="text-[15px] font-semibold">Webhooks</h1>
      </header>
      <EmptyState icon={Webhook} title="Coming in a later prompt" description="Outgoing webhooks for incoming messages and status updates." />
    </section>
  );
}
