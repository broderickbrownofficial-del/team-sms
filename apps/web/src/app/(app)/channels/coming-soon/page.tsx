import Link from "next/link";
import { Wrench } from "lucide-react";
import { EmptyState } from "@sms/ui";

export default function ChannelComingSoonPage() {
  return (
    <div className="mx-auto max-w-xl">
      <header className="mb-4 flex items-center gap-3">
        <Link href="/channels/connect" className="text-[13px] text-blue-strong hover:underline">← Connect a new channel</Link>
      </header>
      <section className="rounded-bubble border border-border-1 bg-panel">
        <EmptyState
          icon={Wrench}
          title="Coming later"
          description="This channel type is on the roadmap. Every channel is a provider adapter behind the same interface, so when it lands it plugs into the same inbox, contacts and campaigns without changes."
        />
      </section>
    </div>
  );
}
