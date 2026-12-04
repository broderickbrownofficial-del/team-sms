"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ChevronRight, Plus, ShieldX } from "lucide-react";
import type { Channel } from "@sms/shared";
import { ApiError, getApiClient } from "@/lib/api/client";
import { Button } from "@sms/ui";
import { EmptyState } from "@sms/ui";

const TYPE_LABELS: Record<Channel["type"], string> = {
  SMS_TWILIO: "SMS (with Twilio)",
  SMS_TELNYX: "SMS (with Telnyx)",
  SMS_SIGNALHOUSE: "SMS (with SignalHouse)",
  SMS_TWILIO_MESSAGING_SERVICE: "SMS with Twilio Messaging Service",
};

export default function ChannelsPage() {
  const [channels, setChannels] = useState<Channel[] | null>(null);
  const [denied, setDenied] = useState(false);

  useEffect(() => {
    getApiClient()
      .listChannels()
      .then(setChannels)
      .catch((e) => setDenied(e instanceof ApiError && e.status === 403));
  }, []);

  if (denied) {
    return (
      <section className="rounded-bubble border border-border-1 bg-panel">
        <EmptyState icon={ShieldX} title="Not authorised" description="Channels are managed by the Owner and Admins." />
      </section>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <header className="flex items-center justify-between">
        <h1 className="text-[17px] font-semibold">Channels</h1>
        <Link href="/channels/connect">
          <Button variant="primary" size="sm">
            <Plus size={13} /> Connect a new channel
          </Button>
        </Link>
      </header>

      {channels === null ? (
        <p className="text-[13px] text-text-muted">Loading…</p>
      ) : channels.length === 0 ? (
        <section className="rounded-bubble border border-border-1 bg-panel">
          <EmptyState
            icon={ChevronRight}
            title="No channels yet"
            description="Connect your number to start receiving and sending messages in this workspace."
            action={
              <Link href="/channels/connect">
                <Button variant="primary">Connect a new channel</Button>
              </Link>
            }
          />
        </section>
      ) : (
        <section className="overflow-hidden rounded-bubble border border-border-1 bg-panel">
          {channels.map((c) => (
            <Link
              key={c.id}
              href={`/channels/${c.id}`}
              className="flex items-center gap-3 border-b border-border-2 px-4 py-3 transition-colors last:border-0 hover:bg-cloud-grey"
            >
              <span className={`size-2.5 shrink-0 rounded-full ${c.kind === "NUMBER" ? "bg-blue-strong" : "bg-electric-blue"}`} />
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-medium leading-5">{TYPE_LABELS[c.type]}</span>
                <span className="block truncate font-mono text-[12px] text-text-muted">{c.number ?? c.messagingServiceSid ?? c.label}</span>
              </span>
              <ChevronRight size={16} className="text-text-muted" />
            </Link>
          ))}
        </section>
      )}
    </div>
  );
}
