"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Copy, Plus, Trash2 } from "lucide-react";
import type { WebhookInfo } from "@sms/shared";
import { ApiError, getApiClient } from "@/lib/api/client";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Toggle } from "@/components/ui/toggle";
import { useToast } from "@/components/ui/toast";

const EVENTS = [
  { id: "message.incoming", label: "Incoming message" },
  { id: "message.status", label: "Delivery status update" },
];

export default function WebhooksPage() {
  const toast = useToast();
  const [hooks, setHooks] = useState<WebhookInfo[]>([]);
  const [adding, setAdding] = useState(false);
  const [url, setUrl] = useState("https://");
  const [events, setEvents] = useState<string[]>(["message.incoming"]);
  const [secret, setSecret] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [deleting, setDeleting] = useState<WebhookInfo | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    getApiClient()
      .listWebhooks()
      .then(setHooks)
      .catch(() => {});
  }, []);

  useEffect(load, [load]);

  return (
    <section className="rounded-bubble border border-border-1 bg-panel">
      <header className="flex h-12 items-center justify-between border-b border-border-1 px-4">
        <h1 className="text-[15px] font-semibold">Webhooks</h1>
        <Button variant="primary" size="sm" onClick={() => setAdding(true)}>
          <Plus size={13} /> Add webhook
        </Button>
      </header>

      <div className="p-4">
        <p className="mb-3 max-w-xl text-[13px] text-text-secondary">
          Outgoing webhooks post incoming messages and status updates to your own URLs. The secret signs every
          request — verify it before trusting the payload.
        </p>
        {hooks.length === 0 ? (
          <p className="rounded-bubble border border-border-1 px-3 py-8 text-center text-[13px] text-text-muted">No webhooks yet.</p>
        ) : (
          <div className="flex flex-col gap-2">
            {hooks.map((h) => (
              <div key={h.id} className="flex items-center gap-3 rounded-bubble border border-border-1 p-3">
                <Toggle checked={h.active} onChange={(active) => getApiClient().setWebhookActive(h.id, active).then(load).catch(() => {})} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-mono text-[13px]">{h.url}</p>
                  <p className="mt-0.5 flex flex-wrap gap-1">
                    {h.events.map((e) => (
                      <span key={e} className="rounded-btn bg-border-2 px-1.5 py-0.5 text-[11px] text-text-secondary">{e}</span>
                    ))}
                  </p>
                </div>
                <Button variant="ghost" size="sm" onClick={() => setDeleting(h)}>
                  <Trash2 size={13} /> Delete
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>

      <Modal
        open={adding}
        onClose={() => {
          setAdding(false);
          setSecret(null);
        }}
        title={secret ? "Webhook created" : "Add webhook"}
        footer={
          secret ? (
            <Button variant="primary" onClick={() => { setAdding(false); setSecret(null); load(); }}>I saved the secret — close</Button>
          ) : (
            <>
              <Button variant="ghost" onClick={() => setAdding(false)} disabled={busy}>Cancel</Button>
              <Button
                variant="primary"
                disabled={busy || !url.startsWith("https://") || events.length === 0}
                onClick={async () => {
                  setBusy(true);
                  try {
                    const { secret } = await getApiClient().createWebhook({ url, events });
                    setSecret(secret);
                    load();
                  } catch (e) {
                    toast("error", e instanceof ApiError ? e.message : "Could not create the webhook.");
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {busy ? "Creating…" : "Create webhook"}
              </Button>
            </>
          )
        }
      >
        {secret ? (
          <div className="flex flex-col gap-2">
            <p className="text-[13px] font-medium text-warning">Save the signing secret now — it is shown only once.</p>
            <div className="flex items-center gap-2 rounded-btn border border-border-1 bg-cloud-grey px-3 py-2">
              <code className="min-w-0 flex-1 truncate font-mono text-[12px]">{secret}</code>
              <Button variant="secondary" size="sm" onClick={async () => { await navigator.clipboard.writeText(secret).catch(() => {}); setCopied(true); }}>
                {copied ? <Check size={12} /> : <Copy size={12} />} {copied ? "Copied" : "Copy"}
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <label className="flex flex-col gap-1 text-[13px] text-text-secondary">
              URL (https://)
              <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://example.com/hooks/sms" className="font-mono text-[13px]" />
            </label>
            <div>
              <p className="mb-1 text-[13px] text-text-secondary">Events</p>
              {EVENTS.map((e) => (
                <Checkbox
                  key={e.id}
                  label={e.label}
                  checked={events.includes(e.id)}
                  onChange={(ev) => setEvents((list) => (ev.target.checked ? [...list, e.id] : list.filter((x) => x !== e.id)))}
                />
              ))}
            </div>
            <p className="text-[12px] text-text-muted">A signing secret is generated automatically and shown once.</p>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={deleting !== null}
        title="Delete webhook"
        description={`Stop posting to ${deleting?.url ?? ""}? This cannot be undone.`}
        confirmLabel="Delete"
        danger
        onClose={() => setDeleting(null)}
        onConfirm={() =>
          deleting &&
          getApiClient()
            .deleteWebhook(deleting.id)
            .then(() => {
              setDeleting(null);
              toast("success", "Webhook deleted.");
              load();
            })
            .catch((e) => toast("error", e instanceof ApiError ? e.message : "Could not delete."))
        }
      />
    </section>
  );
}
