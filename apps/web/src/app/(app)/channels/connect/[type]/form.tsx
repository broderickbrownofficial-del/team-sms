"use client";

export function generateStaticParams() {
  return [];
}

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ApiError, getClient } from "@/lib/api/client";
import { catalogEntry } from "@/lib/channel-catalog";
import { Button } from "@sms/ui";
import { Input } from "@sms/ui";
import { Select } from "@sms/ui";
import { useToast } from "@sms/ui";

const TITLES: Record<string, string> = {
  "sms-twilio": "SMS (with Twilio)",
  "sms-telnyx": "SMS (with Telnyx)",
  "sms-signalhouse": "SMS (with SignalHouse)",
  "sms-twilio-messaging-service": "SMS with Twilio Messaging Service",
};

export default function ChannelConnectForm() {
  const params = useParams();
  // Pages mode: the type is in the query string.
  const queryType = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("type") : null;
  const router = useRouter();
  const toast = useToast();
  const type = String(queryType ?? params.type ?? "");
  const [available, setAvailable] = useState<string[]>([]);
  const [number, setNumber] = useState("");
  const [sid, setSid] = useState("");
  const [token, setToken] = useState("");
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const needsCreds = type !== "sms-twilio-messaging-service";

  async function fetchNumbers() {
    setBusy(true);
    setError("");
    try {
      const client = getClient("channels");
      const ns = await client.listAvailableNumbers({
        type: type.toUpperCase().replace(/-/g, "_") as "SMS_TWILIO",
        accountSid: type === "sms-twilio" ? sid : undefined,
        authToken: token,
        apiKey: type === "sms-telnyx" || type === "sms-signalhouse" ? sid : undefined,
      });
      setAvailable(ns);
      if (ns[0]) setNumber(ns[0]);
      if (ns.length === 0) setError("No messaging numbers found on that account.");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not list the numbers — check the credentials.");
    } finally {
      setBusy(false);
    }
  }

  const sidPlaceholder = type === "sms-twilio-messaging-service" ? "MGxxxxxxxx" : "ACxxxxxxxx";
  const sidLabel =
    type === "sms-telnyx" || type === "sms-signalhouse"
      ? "API key"
      : type === "sms-twilio-messaging-service"
        ? "Messaging Service SID"
        : "Account SID";

  async function submit() {
    setBusy(true);
    setError("");
    try {
      await getClient("channels").connectChannel({
        type: type.toUpperCase().replace(/-/g, "_") as "SMS_TWILIO",
        accountSid: type === "sms-twilio" ? sid : undefined,
        messagingServiceSid: type === "sms-twilio-messaging-service" ? sid : undefined,
        authToken: token,
        number: type === "sms-twilio-messaging-service" ? undefined : number,
        label: label || undefined,
      });
      toast("success", "Channel connected. Webhook URLs are set automatically (Part 2 wires the provider).");
      router.push("/channels");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not connect.");
    } finally {
      setBusy(false);
    }
  }

  const valid =
    token.length >= 8 &&
    (type === "sms-twilio-messaging-service"
      ? /^MG[a-z0-9]{8,}$/i.test(sid)
      : type === "sms-twilio"
        ? /^AC[a-z0-9]{8,}$/i.test(sid)
        : sid.length >= 8) &&
    (type === "sms-twilio-messaging-service" || !!number);

  return (
    <div className="mx-auto max-w-xl">
      <header className="mb-4 flex items-center gap-3">
        <Link href="/channels" className="text-[13px] text-blue-strong hover:underline">← Connect a new channel</Link>
      </header>
      <section className="rounded-bubble border border-border-1 bg-panel p-5">
        <h1 className="mb-1 text-[17px] font-semibold">{TITLES[type] ?? "Connect channel"}</h1>
        <p className="mb-4 text-[13px] text-text-secondary">
          {catalogEntry("sms-twilio")?.description}
        </p>

        <div className="flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-[13px] text-text-secondary">
            {sidLabel}
            <Input value={sid} onChange={(e) => setSid(e.target.value)} placeholder={sidPlaceholder} className="font-mono" autoComplete="off" />
          </label>
          <label className="flex flex-col gap-1 text-[13px] text-text-secondary">
            {type === "sms-telnyx" || type === "sms-signalhouse" ? "API secret" : "Auth token"}
            <Input type="password" value={token} onChange={(e) => setToken(e.target.value)} placeholder="••••••••" autoComplete="new-password" />
          </label>
          {needsCreds ? (
            <div className="flex flex-col gap-1 text-[13px] text-text-secondary">
              <Button variant="secondary" size="sm" className="self-start" disabled={busy || token.length < 8 || sid.length < 8} onClick={fetchNumbers}>
                {available.length > 0 ? "Refresh my numbers" : "Fetch my numbers"}
              </Button>
              {available.length > 0 ? (
                <label className="flex flex-col gap-1">
                  Pick the number to use
                  <Select value={number} onChange={(e) => setNumber(e.target.value)} className="font-mono text-[13px]">
                    {available.map((n) => (
                      <option key={n} value={n}>{n}</option>
                    ))}
                  </Select>
                </label>
              ) : (
                <span className="text-[12px] text-text-muted">Enter the credentials above, then fetch the numbers on the account.</span>
              )}
            </div>
          ) : null}
          <label className="flex flex-col gap-1 text-[13px] text-text-secondary">
            Channel label (optional)
            <Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder='e.g. "SMS (with Twilio)"' />
          </label>
          <p className="text-[12px] text-text-muted">
            The credentials are validated against the provider, stored encrypted (AES-256-GCM), and the inbound +
            status webhook URLs are set on the provider automatically.
          </p>
          {error ? <p className="text-[12px] text-error">{error}</p> : null}
          <div className="flex gap-2">
            <Button variant="primary" disabled={busy || !valid} onClick={submit}>
              {busy ? "Validating…" : "Validate & connect"}
            </Button>
            <Button variant="ghost" onClick={() => router.push("/channels/connect")}>Cancel</Button>
          </div>
        </div>
      </section>
    </div>
  );
}
