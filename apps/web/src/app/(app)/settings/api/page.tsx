"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Copy, Plus } from "lucide-react";
import type { ApiKeyInfo } from "@sms/shared";
import { ApiError, getApiClient } from "@/lib/api/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DataTable } from "@/components/ui/data-table";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";

export default function ApiKeysPage() {
  const toast = useToast();
  const [keys, setKeys] = useState<ApiKeyInfo[]>([]);
  const [creating, setCreating] = useState(false);
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [revoking, setRevoking] = useState<ApiKeyInfo | null>(null);
  const [newKey, setNewKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const load = useCallback(() => {
    getApiClient()
      .listApiKeys()
      .then(setKeys)
      .catch(() => {});
  }, []);

  useEffect(load, [load]);

  return (
    <section className="rounded-bubble border border-border-1 bg-panel">
      <header className="flex h-12 items-center justify-between border-b border-border-1 px-4">
        <h1 className="text-[15px] font-semibold">API</h1>
        <Button variant="primary" size="sm" onClick={() => setCreating(true)}>
          <Plus size={13} /> New API key
        </Button>
      </header>

      <div className="p-4">
        <p className="mb-3 max-w-xl text-[13px] text-text-secondary">
          The key authenticates our own integrations. Show it in full only once, when it is created — only the
          prefix is stored for the list.
        </p>
        <DataTable
          rows={keys}
          rowKey={(k) => k.id}
          pageSize={8}
          emptyMessage="No API keys."
          columns={[
            { key: "label", header: "Label", sortable: true, value: (k) => k.label, render: (k) => <span className="font-medium">{k.label}</span> },
            { key: "prefix", header: "Key", value: (k) => k.prefix, render: (k) => <span className="font-mono text-[12px]">{k.prefix}…</span> },
            { key: "created", header: "Created", sortable: true, value: (k) => k.createdAt, render: (k) => <span className="font-mono text-[12px]">{new Date(k.createdAt).toLocaleDateString()}</span> },
            { key: "used", header: "Last used", value: (k) => k.lastUsedAt ?? "", render: (k) => <span className="font-mono text-[12px]">{k.lastUsedAt ? new Date(k.lastUsedAt).toLocaleString() : "never"}</span> },
            {
              key: "status",
              header: "Status",
              value: (k) => (k.revokedAt ? "revoked" : "active"),
              render: (k) => (k.revokedAt ? <Badge variant="error">revoked</Badge> : <Badge variant="blue">active</Badge>),
            },
            {
              key: "actions",
              header: "",
              align: "right",
              render: (k) =>
                k.revokedAt ? null : (
                  <Button variant="ghost" size="sm" onClick={() => setRevoking(k)}>
                    Revoke
                  </Button>
                ),
            },
          ]}
        />
      </div>

      {/* Create + show-once */}
      <Modal
        open={creating}
        onClose={() => {
          setCreating(false);
          setNewKey(null);
        }}
        title={newKey ? "API key created" : "New API key"}
        footer={
          newKey ? (
            <Button variant="primary" onClick={() => { setCreating(false); setNewKey(null); load(); }}>
              I saved it — close
            </Button>
          ) : (
            <>
              <Button variant="ghost" onClick={() => setCreating(false)} disabled={busy}>Cancel</Button>
              <Button
                variant="primary"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    const { key } = await getApiClient().createApiKey(label);
                    setNewKey(key);
                    load();
                  } catch (e) {
                    toast("error", e instanceof ApiError ? e.message : "Could not create the key.");
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {busy ? "Creating…" : "Create key"}
              </Button>
            </>
          )
        }
      >
        {newKey ? (
          <div className="flex flex-col gap-2">
            <p className="text-[13px] font-medium text-warning">Copy it now — this is the only time the full key is shown.</p>
            <div className="flex items-center gap-2 rounded-btn border border-border-1 bg-cloud-grey px-3 py-2">
              <code className="min-w-0 flex-1 truncate font-mono text-[12px]">{newKey}</code>
              <Button
                variant="secondary"
                size="sm"
                onClick={async () => {
                  await navigator.clipboard.writeText(newKey).catch(() => {});
                  setCopied(true);
                }}
              >
                {copied ? <Check size={12} /> : <Copy size={12} />} {copied ? "Copied" : "Copy"}
              </Button>
            </div>
          </div>
        ) : (
          <label className="flex flex-col gap-1 text-[13px] text-text-secondary">
            Label
            <Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Zapier integration" />
          </label>
        )}
      </Modal>

      <ConfirmDialog
        open={revoking !== null}
        title="Revoke API key"
        description={`Revoke "${revoking?.label ?? ""}" (${revoking?.prefix ?? ""}…)? Anything using it stops working immediately.`}
        confirmLabel="Revoke"
        danger
        onClose={() => setRevoking(null)}
        onConfirm={() =>
          revoking &&
          getApiClient()
            .revokeApiKey(revoking.id)
            .then(() => {
              setRevoking(null);
              toast("success", "API key revoked.");
              load();
            })
            .catch((e) => toast("error", e instanceof ApiError ? e.message : "Could not revoke."))
        }
      />
    </section>
  );
}
