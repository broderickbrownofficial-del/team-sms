"use client";

import { useEffect, useState } from "react";
import { ChevronRight, Plus, ShieldX } from "lucide-react";
import type { Channel } from "@sms/shared";
import { ApiError, getClient, siteBase as sb } from "@/lib/api/client";
import { PAGES_MODE, useRouteId, writeRouteId } from "@/lib/route";
import { ChannelDetail } from "./[id]/detail";
import { Button } from "@sms/ui";
import { EmptyState } from "@sms/ui";

const TYPE_LABELS: Record<Channel["type"], string> = {
  SMS_TWILIO: "SMS (with Twilio)",
  SMS_TELNYX: "SMS (with Telnyx)",
  SMS_SIGNALHOUSE: "SMS (with SignalHouse)",
  SMS_TWILIO_MESSAGING_SERVICE: "SMS with Twilio Messaging Service",
};

function openConnect(pagePath: string): void {
  // The connect flow lives on its own page: the catalog, then the form.
  if (PAGES_MODE) {
    window.location.assign(`${pagePath}/connect/`);
  } else {
    window.location.assign(`${pagePath}/connect`);
  }
}

export default function ChannelsPage() {
  const [channels, setChannels] = useState<Channel[] | null>(null);
  const [denied, setDenied] = useState(false);
  // Pages mode: /channels/?ch=<id> — normal app: /channels/<id>.
  const routeId = useRouteId("ch", undefined);
  const [detailId, setDetailId] = useState<string | null>(routeId ?? null);

  useEffect(() => {
    setDetailId(routeId ?? null);
  }, [routeId]);

  useEffect(() => {
    getClient("channels")
      .listChannels()
      .then(setChannels)
      .catch((e) => setDenied(e instanceof ApiError && e.status === 403));
  }, []);

  if (detailId) {
    return (
      <ChannelDetail
        id={detailId}
        onBack={() => {
          setDetailId(null);
          writeRouteId("ch", null, `${sb()}/channels`, "replace");
        }}
      />
    );
  }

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
        <Button variant="primary" size="sm" onClick={() => openConnect(`${sb()}/channels`)}>
          <Plus size={13} /> Connect a new channel
        </Button>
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
              <Button variant="primary" onClick={() => openConnect(`${sb()}/channels`)}>
                Connect a new channel
              </Button>
            }
          />
        </section>
      ) : (
        <section className="overflow-hidden rounded-bubble border border-border-1 bg-panel">
          {channels.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => {
                setDetailId(c.id);
                writeRouteId("ch", c.id, `${sb()}/channels`);
              }}
              className="flex w-full items-center gap-3 border-b border-border-2 px-4 py-3 text-left transition-colors last:border-0 hover:bg-cloud-grey"
            >
              <span className={`size-2.5 shrink-0 rounded-full ${c.kind === "NUMBER" ? "bg-blue-strong" : "bg-electric-blue"}`} />
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-medium leading-5">{TYPE_LABELS[c.type]}</span>
                <span className="block truncate font-mono text-[12px] text-text-muted">{c.number ?? c.messagingServiceSid ?? c.label}</span>
              </span>
              <ChevronRight size={16} className="shrink-0 text-text-muted" />
            </button>
          ))}
        </section>
      )}
    </div>
  );
}
