import { PhoneCall } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";

export default function BulkCallingPage() {
  return (
    <section className="rounded-bubble border border-border-1 bg-panel">
      <header className="flex h-12 items-center border-b border-border-1 px-4">
        <h1 className="text-[15px] font-semibold">Bulk calling</h1>
      </header>
      <EmptyState
        icon={PhoneCall}
        title="Coming later"
        description="Bulk calling plays a recorded audio file to a list of numbers. It is out of the first release: pre-recorded marketing calls to US numbers need prior express written consent (stricter than texts), and Twilio voice adds cost and setup. We revisit it once SMS is stable."
      />
    </section>
  );
}
