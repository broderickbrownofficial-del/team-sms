"use client";

import { useState } from "react";
import { PhoneCall } from "lucide-react";
import type { WorkspaceProvider } from "@sms/shared";
import { ApiError, getApiClient } from "@/lib/api/client";
import { useMe } from "@/components/shell/me-context";
import { useWorkspace } from "@/components/shell/workspace-context";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";

const PROVIDERS: Array<WorkspaceProvider> = ["TWILIO", "TELNYX", "SIGNALHOUSE"];

export default function NumberSettingsPage() {
  const { me } = useMe();
  const { workspace } = useWorkspace();
  const toast = useToast();
  const [connecting, setConnecting] = useState(false);
  const [provider, setProvider] = useState<WorkspaceProvider>("TWILIO");
  const [sid, setSid] = useState("");
  const [token, setToken] = useState("");
  const [number, setNumber] = useState("");
  const [bulkSid, setBulkSid] = useState(workspace?.bulkService ?? "");
  const [bulkConnecting, setBulkConnecting] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!me) return null;
  // Owner or that workspace's Admin.
  if (me.role === "AGENT") {
    return (
      <section className="rounded-bubble border border-border-1 bg-panel">
        <header className="flex h-12 items-center border-b border-border-1 px-4">
          <h1 className="text-[15px] font-semibold">Number & bulk service</h1>
        </header>
        <p className="p-4 text-[13px] text-text-secondary">
          Only the Owner or this workspace Admin can change the number settings.
        </p>
      </section>
    );
  }

  return (
    <section className="rounded-bubble border border-border-1 bg-panel">
      <header className="flex h-12 items-center border-b border-border-1 px-4">
        <h1 className="text-[15px] font-semibold">Number & bulk service</h1>
      </header>

      <div className="flex flex-col gap-4 p-4">
        {/* Current number */}
        <div className="flex flex-wrap items-center gap-3 rounded-bubble border border-border-1 p-3">
          <span className="inline-flex size-9 items-center justify-center rounded-full bg-electric-blue/10 text-blue-strong">
            <PhoneCall size={16} />
          </span>
          <div className="min-w-0">
            <p className="font-mono text-[14px]">{workspace?.number ?? "—"}</p>
            <p className="text-[12px] text-text-muted">{workspace?.name}</p>
          </div>
          <span className="ml-auto flex items-center gap-2">
            <Badge variant="blue">{workspace?.provider.toLowerCase()}</Badge>
            <Badge variant={workspace?.registrationStatus === "VERIFIED" ? "blue" : "warning"}>
              {workspace?.registrationStatus === "VERIFIED" ? "verified" : (workspace?.registrationStatus ?? "").toLowerCase()}
            </Badge>
            <Badge variant={workspace?.status === "ACTIVE" ? "blue" : "warning"}>{(workspace?.status ?? "").toLowerCase()}</Badge>
          </span>
        </div>

        {/* Connect number */}
        {!connecting ? (
          <Button variant="secondary" size="sm" className="self-start" onClick={() => setConnecting(true)}>
            Connect number
          </Button>
        ) : (
          <div className="flex flex-col gap-3 rounded-bubble border border-border-1 p-3">
            <p className="text-[13px] font-medium">Connect a new number</p>
            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-1 text-[13px] text-text-secondary">
                Provider
                <Select value={provider} onChange={(e) => setProvider(e.target.value as WorkspaceProvider)} className="text-[13px]">
                  {PROVIDERS.map((prov) => (
                    <option key={prov} value={prov}>{prov.charAt(0) + prov.slice(1).toLowerCase()}</option>
                  ))}
                </Select>
              </label>
              <label className="flex flex-col gap-1 text-[13px] text-text-secondary">
                Pick the number
                <Input value={number} onChange={(e) => setNumber(e.target.value)} placeholder="+1…" className="font-mono" />
              </label>
              <label className="flex flex-col gap-1 text-[13px] text-text-secondary">
                Account SID / API key
                <Input value={sid} onChange={(e) => setSid(e.target.value)} placeholder="AC…" autoComplete="off" />
              </label>
              <label className="flex flex-col gap-1 text-[13px] text-text-secondary">
                Auth token / API secret
                <Input type="password" value={token} onChange={(e) => setToken(e.target.value)} placeholder="••••••" autoComplete="new-password" />
              </label>
            </div>
            <p className="text-[11px] text-text-muted">
              Credentials are validated against the provider and stored encrypted (key outside the database).
              Inbound and status webhooks are set automatically — wired up in Part 2.
            </p>
            {sid.trim() && token.trim() && number.trim() ? (
              <p className="text-[12px] text-text-secondary">
                Will connect <span className="font-mono">{number}</span> via {provider}.
              </p>
            ) : (
              <p className="text-[12px] text-warning">Fill credentials and the number to enable connecting.</p>
            )}
            <div className="flex gap-2">
              <Button
                variant="primary"
                size="sm"
                disabled={!sid.trim() || !token.trim() || !number.trim()}
                onClick={async () => {
                  setBusy(true);
                  try {
                    // UI only in this step — the real connection happens against the provider in Part 2.
                    await getApiClient().setWorkspace(workspace?.id ?? "");
                    toast("success", "Number validated (mock) — real connection arrives in Part 2.");
                    setConnecting(false);
                    setSid("");
                    setToken("");
                    setNumber("");
                  } catch (e) {
                    toast("error", e instanceof ApiError ? e.message : "Could not connect.");
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {busy ? "Validating…" : "Validate & connect"}
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setConnecting(false)}>Cancel</Button>
            </div>
          </div>
        )}

        {/* Bulk service */}
        <div className="flex flex-col gap-2 rounded-bubble border border-border-1 p-3">
          <p className="text-[13px] font-medium">Bulk Messaging Service (optional)</p>
          <p className="text-[12px] text-text-muted">
            Used only by Bulk messaging. Compose and inbox replies always use the workspace number.
          </p>
          <div className="flex items-end gap-2">
            <label className="flex-1 text-[13px] text-text-secondary">
              Twilio Messaging Service SID
              <Input value={bulkSid} onChange={(e) => setBulkSid(e.target.value)} placeholder="MG…" className="font-mono" />
            </label>
            <Button
              variant="secondary"
              disabled={bulkConnecting || bulkSid === (workspace?.bulkService ?? "")}
              onClick={async () => {
                setBulkConnecting(true);
                try {
                  await getApiClient().setWorkspace(workspace?.id ?? "");
                  toast("success", "Bulk service saved (mock).");
                } catch (e) {
                  toast("error", e instanceof ApiError ? e.message : "Could not save.");
                } finally {
                  setBulkConnecting(false);
                }
              }}
            >
              Save
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}
