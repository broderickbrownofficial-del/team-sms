"use client";

import Link from "next/link";
import { ExternalLink } from "lucide-react";

const CHANNELS = [
  { name: "WhatsApp", needs: "Approved WhatsApp sender + message templates.", release: "Third" },
  { name: "Telegram", needs: "Bot token from BotFather.", release: "Third" },
  { name: "Website click-to-text widget", needs: "Our embeddable script; replies go to SMS.", release: "Second" },
  { name: "Website contact form", needs: "Our embeddable form; creates a contact + conversation.", release: "Second" },
  { name: "Facebook Messenger & page comments", needs: "Meta developer app + app review (weeks).", release: "Later" },
  { name: "Instagram direct messages", needs: "Same Meta app + Instagram business account.", release: "Later" },
  { name: "Google Business reviews & questions", needs: "Google Business Profile API access.", release: "Later" },
];

export default function OtherChannelsPage() {
  return (
    <section className="rounded-bubble border border-border-1 bg-panel">
      <header className="flex h-12 items-center border-b border-border-1 px-4">
        <h1 className="text-[15px] font-semibold">Other channels</h1>
      </header>
      <div className="p-4">
        <p className="mb-3 text-[13px] text-text-secondary">
          Every channel is a provider adapter behind the same interface, so adding one never changes the inbox,
          contacts or campaigns. SMS (Twilio, Telnyx, SignalHouse) is available today —{" "}
          <Link href="/settings/number" className="text-blue-strong hover:underline">manage numbers</Link>.
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          {CHANNELS.map((c) => (
            <div key={c.name} className="flex items-start justify-between gap-3 rounded-bubble border border-border-1 p-3">
              <div className="min-w-0">
                <p className="text-[13px] font-medium">{c.name}</p>
                <p className="text-[12px] text-text-muted">{c.needs}</p>
              </div>
              <span className="inline-flex shrink-0 items-center gap-1 rounded-btn bg-border-2 px-1.5 py-0.5 text-[11px] text-text-secondary">
                <ExternalLink size={10} /> coming {c.release.toLowerCase()}
              </span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
