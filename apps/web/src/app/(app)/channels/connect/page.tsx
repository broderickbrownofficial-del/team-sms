"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight, Lock } from "lucide-react";
import { catalogEntry, CATALOG_GROUPS } from "@/lib/channel-catalog";
import { ApiError, getApiClient } from "@/lib/api/client";
import { useToast } from "@sms/ui";
import ChannelConnectForm from "./[type]/form";

export default function ConnectChannelPage() {
  const router = useRouter();
  const toast = useToast();
  // Pages mode: /channels/connect/?type=<type> renders the form directly —
  // one real prerendered page, no dynamic path.
  const queryType = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("type") : null;
  if (queryType) {
    return <ChannelConnectForm />;
  }

  async function startConnect(entryId: string) {
    const entry = catalogEntry(entryId);
    if (!entry) return;
    if (!entry.connectType) {
      router.push("/channels/coming-soon");
      return;
    }
    try {
      // Pre-check: one number per workspace / one bulk service.
      const channels = await getApiClient().listChannels();
      if (entry.connectType === "SMS_TWILIO_MESSAGING_SERVICE") {
        if (channels.some((c) => c.kind === "BULK_SERVICE")) {
          toast("error", "This workspace already has a bulk Messaging Service channel.");
          return;
        }
      } else if (channels.some((c) => c.kind === "NUMBER")) {
        toast("error", "One number per workspace — this workspace already has a number channel.");
        return;
      }
      if (process.env.NEXT_PUBLIC_PREVIEW_PAGES === "1") {
        // Pages mode: the type travels in the query string (real prerendered page).
        window.location.assign(`../connect/?type=${entry.connectType.toLowerCase().replace(/_/g, "-")}`);
        return;
      }
      router.push(`/channels/connect/${entry.connectType.toLowerCase().replace(/_/g, "-")}`);
    } catch (e) {
      toast("error", e instanceof ApiError ? e.message : "Could not open the form.");
    }
  }

  return (
    <div className="mx-auto max-w-2xl">
      <header className="mb-4 flex items-center gap-3">
        <Link href="/channels" className="text-[13px] text-blue-strong hover:underline">← Channels</Link>
        <h1 className="text-[17px] font-semibold">Connect a new channel</h1>
      </header>

      {CATALOG_GROUPS.map((group) => (
        <section key={group.id} className="mb-5">
          <h2 className="mb-1 border-b border-border-1 pb-1.5 text-[15px] font-medium">{group.label}</h2>
          <div className="flex flex-col">
            {group.entries.map((entry) => {
              const workable = !!entry.connectType;
              return (
                <button
                  key={group.id + entry.id}
                  type="button"
                  onClick={() => workable && startConnect(entry.id)}
                  className={`flex items-center gap-3 border-b border-border-2 px-2 py-3 text-left transition-colors last:border-0 ${
                    workable ? "hover:bg-cloud-grey" : "cursor-default opacity-70"
                  }`}
                >
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-border-2 text-text-secondary">
                    <ChannelGlyph id={entry.id} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      <span className="text-[14px] font-medium text-blue-strong">{entry.name}</span>
                      {entry.free ? <span className="rounded-btn bg-border-2 px-1 text-[10px] font-medium text-text-secondary">FREE</span> : null}
                    </span>
                    <span className="block text-[12px] leading-snug text-text-secondary">{entry.description}</span>
                  </span>
                  {workable ? (
                    <ChevronRight size={16} className="shrink-0 text-text-muted" />
                  ) : (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-btn bg-border-2 px-1.5 py-0.5 text-[10px] text-text-secondary">
                      <Lock size={9} /> coming later
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

function ChannelGlyph({ id }: { id: string }) {
  const glyph = id.startsWith("whatsapp") ? "WA" : id.includes("instagram") ? "IG" : id === "telegram" ? "TG" : id === "viber" ? "VB" : id.startsWith("sms") ? "SMS" : id.includes("google") ? "G" : id.includes("facebook") ? "FB" : id === "form" ? "F" : "W";
  return <span className="font-mono text-[10px] font-semibold">{glyph}</span>;
}
