"use client";

export function generateStaticParams() {
  return [];
}

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Check, Copy, RefreshCw, ShieldX, Trash2 } from "lucide-react";
import type { Channel } from "@sms/shared";
import { ApiError, getClient } from "@/lib/api/client";
import { Badge } from "@sms/ui";
import { EmptyState } from "@sms/ui";
import { Button } from "@sms/ui";
import { ConfirmDialog } from "@sms/ui";
import { Input } from "@sms/ui";
import { Modal } from "@sms/ui";
import { useToast } from "@sms/ui";

const TYPE_LABELS: Record<Channel["type"], string> = {
  SMS_TWILIO: "SMS (with Twilio)",
  SMS_TELNYX: "SMS (with Telnyx)",
  SMS_SIGNALHOUSE: "SMS (with SignalHouse)",
  SMS_TWILIO_MESSAGING_SERVICE: "SMS with Twilio Messaging Service",
};

function mask(value: string | null): string {
  if (!value) return "—";
  if (value.length <= 8) return `${value.slice(0, 2)}****`;
  return `${value.slice(0, 4)}****${value.slice(-4)}`;
}

export function ChannelDetail({ id: idProp, onBack }: { id?: string; onBack?: () => void }) {
  const params = useParams();
  const router = useRouter();
  const toast = useToast();
  const id = idProp ?? String(params.id ?? "");
  const [channel, setChannel] = useState<Channel | null>(null);
  const [denied, setDenied] = useState(false);
  const [copied, setCopied] = useState(false);

  const [detailsOpen, setDetailsOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [forwardOpen, setForwardOpen] = useState(false);
  const [senderOpen, setSenderOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const [label, setLabel] = useState("");
  const [number, setNumber] = useState("");
  const [accountSid, setAccountSid] = useState("");
  const [authToken, setAuthToken] = useState("");
  const [forwardNumber, setForwardNumber] = useState("");
  const [senderId, setSenderId] = useState("");
  const [deleteText, setDeleteText] = useState("");
  const [busy, setBusy] = useState(false);

  function load() {
    getClient("channels")
      .getChannel(id)
      .then((c) => {
        setChannel(c);
        setLabel(c.label);
        setNumber(c.number ?? "");
        setForwardNumber(c.forwardingNumber ?? "");
        setSenderId(c.alphanumericSender ?? "");
      })
      .catch((e) => setDenied(e instanceof ApiError && (e.status === 403 || e.status === 404)));
  }

  useEffect(load, [id]);

  function run(fn: () => Promise<unknown>, success: string, close: () => void) {
    setBusy(true);
    fn()
      .then(() => {
        toast("success", success);
        close();
        load();
      })
      .catch((e) => toast("error", e instanceof ApiError ? e.message : "Something went wrong."))
      .finally(() => setBusy(false));
  }

  if (denied) {
    return (
      <section className="rounded-bubble border border-border-1 bg-panel">
        <p className="p-6 text-[13px] text-text-secondary">Not authorised — channels are managed by the Owner and Admins.</p>
      </section>
    );
  }

  if (!channel && denied) {
    return (
      <div className="mx-auto max-w-2xl">
        <button type="button" onClick={onBack} className="text-[13px] text-blue-strong hover:underline">← Channels</button>
        <EmptyState icon={ShieldX} title="Channel not found" description="This channel may have been deleted." />
      </div>
    );
  }
  if (!channel) return <p className="text-[13px] text-text-muted">Loading…</p>;

  const isBulk = channel.kind === "BULK_SERVICE";

  return (
    <div className="mx-auto max-w-2xl">
      <header className="mb-4 flex items-center gap-3">
        <button type="button" onClick={onBack} className="text-[13px] text-blue-strong hover:underline">← Channels</button>
        <h1 className="text-[17px] font-semibold">{TYPE_LABELS[channel.type]}</h1>
        <Badge variant={channel.kind === "NUMBER" ? "blue" : "dark"}>{channel.kind === "NUMBER" ? "number channel" : "bulk service"}</Badge>
      </header>

      <section className="rounded-bubble border border-border-1 bg-panel">
        <div className="flex flex-col gap-3 p-5">
          {/* Channel key */}
          <div>
            <p className="mb-1 text-[13px] text-text-secondary">Channel key</p>
            <div className="flex items-center gap-2">
              <Input value={channel.channelKey} readOnly className="bg-cloud-grey font-mono text-[13px]" />
              <Button
                variant="secondary"
                size="sm"
                onClick={async () => {
                  await navigator.clipboard.writeText(channel.channelKey).catch(() => {});
                  setCopied(true);
                  toast("success", "Channel key copied.");
                }}
              >
                {copied ? <Check size={12} /> : <Copy size={12} />}
              </Button>
            </div>
            <p className="mt-1 text-[12px] text-text-muted">Useful when calling our API.</p>
          </div>

          <Row label={isBulk ? "Messaging service SID" : "Phone number"}>
            <Input value={isBulk ? (channel.messagingServiceSid ?? "") : (channel.number ?? "")} readOnly className="bg-cloud-grey font-mono text-[13px]" />
          </Row>
          <Row label="Channel label">
            <Input value={channel.label} readOnly className="bg-cloud-grey text-[13px]" />
          </Row>
          <Button variant="secondary" size="sm" className="self-start" onClick={() => setDetailsOpen(true)}>
            Edit channel details
          </Button>
        </div>

        <div className="flex flex-col gap-3 border-t border-border-1 p-5">
          <p className="text-[13px] font-semibold">Authentication details</p>
          <Row label={channel.type === "SMS_TELNYX" || channel.type === "SMS_SIGNALHOUSE" ? "API key" : "Account SID"}>
            <Input value={channel.type === "SMS_TELNYX" ? mask(channel.authToken) : (channel.accountSid ?? "—")} readOnly className="bg-cloud-grey font-mono text-[13px]" />
          </Row>
          <Row label={channel.type === "SMS_TELNYX" || channel.type === "SMS_SIGNALHOUSE" ? "API secret" : "Auth token"}>
            <Input value={mask(channel.authToken)} readOnly className="bg-cloud-grey font-mono text-[13px]" />
          </Row>
          <p className="text-[12px] text-text-muted">Only the first 4 and last 4 characters are shown; stored encrypted with the key outside the database.</p>
          <Button variant="secondary" size="sm" className="self-start" onClick={() => { setAuthToken(""); setAuthOpen(true); }}>
            Edit authentication details
          </Button>
        </div>

        {!isBulk ? (
          <>
            <div className="border-t border-border-1 p-5">
              <p className="text-[13px] font-semibold">Call forwarding</p>
              <p className="mb-2 text-[13px] text-text-secondary">Forward calls received on this number to your own number.</p>
              {channel.forwardingNumber ? (
                <p className="mb-2 font-mono text-[12px] text-text-secondary">Currently forwarding to {channel.forwardingNumber}</p>
              ) : null}
              <Button variant="secondary" size="sm" onClick={() => { setForwardNumber(channel.forwardingNumber ?? ""); setForwardOpen(true); }}>
                Set up call forwarding
              </Button>
            </div>

            <div className="border-t border-border-1 p-5">
              <p className="text-[13px] font-semibold">Alphanumeric sender</p>
              <p className="mb-2 text-[13px] text-text-secondary">Use an alphanumeric sender ID for bulk or compose messages.</p>
              {channel.alphanumericSender ? (
                <p className="mb-2 font-mono text-[12px] text-text-secondary">Current sender ID: {channel.alphanumericSender}</p>
              ) : null}
              <Button variant="secondary" size="sm" onClick={() => { setSenderId(channel.alphanumericSender ?? ""); setSenderOpen(true); }}>
                Set alphanumeric sender ID
              </Button>
            </div>
          </>
        ) : (
          <div className="border-t border-border-1 p-5">
            <p className="flex items-center gap-2 text-[13px] font-semibold">
              List of senders
              <Button
                variant="ghost"
                size="sm"
                onClick={() => run(() => getClient("channels").refreshServiceSenders(id), "Sender list refreshed.", () => {})}
              >
                <RefreshCw size={12} /> Refresh
              </Button>
            </p>
            <div className="mt-2 flex flex-col gap-1">
              {channel.senders.length === 0 ? (
                <p className="text-[12px] text-text-muted">No senders yet.</p>
              ) : (
                channel.senders.map((s) => (
                  <span key={s} className="font-mono text-[13px]">{s}</span>
                ))
              )}
            </div>
          </div>
        )}

        <div className="border-t border-border-1 p-5">
          <Button variant="danger" size="sm" onClick={() => { setDeleteText(""); setDeleteOpen(true); }}>
            <Trash2 size={13} /> Delete this channel
          </Button>
        </div>
      </section>

      {/* Edit details */}
      <Modal
        open={detailsOpen}
        onClose={() => setDetailsOpen(false)}
        title="Edit channel details"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDetailsOpen(false)} disabled={busy}>Cancel</Button>
            <Button variant="primary" disabled={busy || !label.trim()} onClick={() => run(() => getClient("channels").updateChannelDetails(id, { label, number }), "Channel details saved.", () => setDetailsOpen(false))}>
              {busy ? "Saving…" : "Save"}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-[13px] text-text-secondary">
            Channel label
            <Input value={label} onChange={(e) => setLabel(e.target.value)} />
          </label>
          {!isBulk ? (
            <label className="flex flex-col gap-1 text-[13px] text-text-secondary">
              Phone number
              <Input value={number} onChange={(e) => setNumber(e.target.value)} className="font-mono" />
            </label>
          ) : null}
        </div>
      </Modal>

      {/* Edit auth */}
      <Modal
        open={authOpen}
        onClose={() => setAuthOpen(false)}
        title="Edit authentication details"
        footer={
          <>
            <Button variant="ghost" onClick={() => setAuthOpen(false)} disabled={busy}>Cancel</Button>
            <Button
              variant="primary"
              disabled={busy || (!accountSid && !authToken)}
              onClick={() => run(() => getClient("channels").updateChannelAuth(id, { accountSid: accountSid || undefined, authToken: authToken || undefined }), "Authentication details saved.", () => setAuthOpen(false))}
            >
              {busy ? "Saving…" : "Save"}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-[13px] text-text-secondary">
            Account SID (leave empty to keep)
            <Input value={accountSid} onChange={(e) => setAccountSid(e.target.value)} placeholder="ACxxxxxxxx" className="font-mono" autoComplete="off" />
          </label>
          <label className="flex flex-col gap-1 text-[13px] text-text-secondary">
            Auth token (leave empty to keep)
            <Input type="password" value={authToken} onChange={(e) => setAuthToken(e.target.value)} placeholder="••••••••" autoComplete="new-password" />
          </label>
          <p className="text-[12px] text-text-muted">Mock placeholders only (ACxxxxxxxx) — real credentials are encrypted in Part 2.</p>
        </div>
      </Modal>

      {/* Call forwarding */}
      <Modal
        open={forwardOpen}
        onClose={() => setForwardOpen(false)}
        title="Set up call forwarding"
        footer={
          <>
            <Button variant="ghost" onClick={() => setForwardOpen(false)} disabled={busy}>Cancel</Button>
            <Button variant="secondary" disabled={busy} onClick={() => run(() => getClient("channels").setCallForwarding(id, null), "Call forwarding removed.", () => setForwardOpen(false))}>
              Remove forwarding
            </Button>
            <Button variant="primary" disabled={busy || !forwardNumber.trim()} onClick={() => run(() => getClient("channels").setCallForwarding(id, forwardNumber), "Call forwarding set.", () => setForwardOpen(false))}>
              {busy ? "Saving…" : "Save"}
            </Button>
          </>
        }
      >
        <label className="flex flex-col gap-1 text-[13px] text-text-secondary">
          Forward calls on {channel.number} to
          <Input value={forwardNumber} onChange={(e) => setForwardNumber(e.target.value)} placeholder="+1 555 000 1234" className="font-mono" />
        </label>
      </Modal>

      {/* Alphanumeric sender */}
      <Modal
        open={senderOpen}
        onClose={() => setSenderOpen(false)}
        title="Set alphanumeric sender ID"
        footer={
          <>
            <Button variant="ghost" onClick={() => setSenderOpen(false)} disabled={busy}>Cancel</Button>
            <Button variant="primary" disabled={busy || !senderId.trim()} onClick={() => run(() => getClient("channels").setAlphanumericSender(id, senderId), "Alphanumeric sender set.", () => setSenderOpen(false))}>
              {busy ? "Saving…" : "Save"}
            </Button>
          </>
        }
      >
        <label className="flex flex-col gap-1 text-[13px] text-text-secondary">
          Sender ID (3–11 letters/digits)
          <Input value={senderId} onChange={(e) => setSenderId(e.target.value)} placeholder="TEXTLA" className="font-mono" />
        </label>
      </Modal>

      {/* Delete: confirm by typing the number (number channel) */}
      <ConfirmDialog
        open={deleteOpen}
        title={`Delete ${channel.label}?`}
        description={
          isBulk
            ? "Bulk campaigns will no longer go out through this Messaging Service. This cannot be undone."
            : "This workspace loses its sending number. Conversations and contacts stay. This cannot be undone."
        }
        confirmLabel="Delete channel"
        danger
        busy={busy}
        onClose={() => setDeleteOpen(false)}
        onConfirm={() =>
          run(() => getClient("channels").deleteChannel(id, isBulk ? undefined : deleteText), "Channel deleted.", () => {
            setDeleteOpen(false);
            onBack?.();
          })
        }
      >
        {!isBulk ? (
          <div className="mt-2">
            <label className="flex flex-col gap-1 text-[13px] text-text-secondary">
              Type {channel.number} to confirm
              <Input value={deleteText} onChange={(e) => setDeleteText(e.target.value)} placeholder={channel.number ?? ""} className="font-mono" />
            </label>
          </div>
        ) : null}
      </ConfirmDialog>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3">
      <span className="w-44 shrink-0 text-[13px] text-text-secondary">{label}</span>
      <span className="min-w-0 flex-1">{children}</span>
    </div>
  );
}
