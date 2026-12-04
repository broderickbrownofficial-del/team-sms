"use client";

import { useCallback, useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { ApiError, getApiClient } from "@sms/mock";
import { Badge } from "@sms/ui";
import { Button } from "@sms/ui";
import { ConfirmDialog } from "@sms/ui";
import { Input } from "@sms/ui";
import { Select } from "@sms/ui";
import { useToast } from "@sms/ui";

interface OptOutRow {
  workspaceId: string;
  workspaceName: string;
  contactId: string;
  phone: string;
  keyword: string | null;
  at: string;
}

export default function OptOutsPage() {
  const toast = useToast();
  const [rows, setRows] = useState<OptOutRow[]>([]);
  const [workspaces, setWorkspaces] = useState<Array<{ id: string; name: string }>>([]);
  const [ws, setWs] = useState("all");
  const [search, setSearch] = useState("");
  const [myRole, setMyRole] = useState<string | null>(null);
  const [globalBlocks, setGlobalBlocks] = useState<string[]>([]);
  const [newBlock, setNewBlock] = useState("");
  const [removing, setRemoving] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    getApiClient()
      .listOptOuts()
      .then(setRows)
      .catch(() => {});
    getApiClient()
      .listGlobalBlocks()
      .then(setGlobalBlocks)
      .catch(() => {});
    getApiClient()
      .listWorkspaces()
      .then(setWorkspaces)
      .catch(() => {});
    getApiClient()
      .getMe()
      .then((m) => setMyRole(m?.role ?? null))
      .catch(() => {});
  }, []);

  useEffect(load, [load]);

  const filtered = rows.filter(
    (r) =>
      (ws === "all" || r.workspaceId === ws) &&
      (!search.trim() || r.phone.includes(search.trim())),
  );

  const isOwner = myRole === "OWNER";

  return (
    <div className="flex flex-col gap-4">
      <header>
        <h1 className="text-[17px] font-semibold">Opt-outs</h1>
        <p className="text-[13px] text-text-secondary">
          Opted-out numbers can never be messaged in bulk. The global block list stops a number across every
          workspace.
        </p>
      </header>

      <section className="rounded-bubble border border-border-1 bg-panel p-4">
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <h2 className="text-[13px] font-semibold">Per workspace</h2>
          <label className="flex items-center gap-1.5 text-[13px] text-text-secondary">
            Workspace
            <Select value={ws} onChange={(e) => setWs(e.target.value)} className="w-52 text-[13px]">
              <option value="all">All my workspaces</option>
              {workspaces.map((w) => (
                <option key={w.id} value={w.id}>{w.name}</option>
              ))}
            </Select>
          </label>
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search number…" className="w-56 font-mono text-[13px]" aria-label="Search opt-outs" />
          <span className="ml-auto font-mono text-[12px] text-text-muted">{filtered.length} rows</span>
        </div>
        <div className="flex flex-col">
          {filtered.length === 0 ? (
            <p className="px-3 py-6 text-center text-[13px] text-text-muted">No opt-outs.</p>
          ) : (
            filtered
              .slice()
              .sort((a, b) => (a.at < b.at ? 1 : -1))
              .slice(0, 50)
              .map((r) => (
                <div key={r.contactId} className="flex items-center gap-3 border-b border-border-2 py-2 text-[13px] last:border-0">
                  <span className="w-32 font-mono text-[12px]">{r.phone}</span>
                  <Badge variant="error">{r.keyword ?? "STOP"}</Badge>
                  <span className="text-text-muted">{r.workspaceName}</span>
                  <span className="ml-auto font-mono text-[11px] text-text-muted">{new Date(r.at).toLocaleDateString()}</span>
                </div>
              ))
          )}
          {filtered.length > 50 ? <p className="pt-2 text-[12px] text-text-muted">Showing the first 50 of {filtered.length}.</p> : null}
        </div>
      </section>

      <section className="rounded-bubble border border-border-1 bg-panel p-4">
        <h2 className="text-[13px] font-semibold">Global block list <Badge variant="dark">Owner managed</Badge></h2>
        <p className="mb-3 mt-1 text-[12px] text-text-muted">
          Numbers here are blocked in every workspace, regardless of opt-out state.
        </p>
        <div className="flex items-center gap-2">
          <Input value={newBlock} onChange={(e) => setNewBlock(e.target.value)} placeholder="+1…" className="w-56 font-mono text-[13px]" />
          <Button
            variant="primary"
            size="sm"
            disabled={!isOwner || busy || !newBlock.trim()}
            onClick={async () => {
              setBusy(true);
              try {
                await getApiClient().addGlobalBlock(newBlock);
                toast("success", "Added to the global block list.");
                setNewBlock("");
                load();
              } catch (e) {
                toast("error", e instanceof ApiError ? e.message : "Could not add.");
              } finally {
                setBusy(false);
              }
            }}
          >
            <Plus size={12} /> Block globally
          </Button>
          {!isOwner ? <span className="text-[12px] text-text-muted">Only the Owner manages this list.</span> : null}
        </div>

        <div className="mt-3 flex flex-col gap-1.5">
          {globalBlocks.length === 0 ? (
            <p className="text-[12px] text-text-muted">The global block list is empty.</p>
          ) : (
            globalBlocks.map((phone) => (
              <div key={phone} className="flex items-center gap-2 rounded-btn bg-cloud-grey px-2.5 py-1.5 text-[13px]">
                <span className="font-mono">{phone}</span>
                {isOwner ? (
                  <Button variant="ghost" size="sm" className="ml-auto" onClick={() => setRemoving(phone)}>
                    <Trash2 size={12} /> Remove
                  </Button>
                ) : null}
              </div>
            ))
          )}
        </div>
      </section>

      <ConfirmDialog
        open={removing !== null}
        title="Remove from global block list"
        description={`${removing ?? ""} will be able to receive bulk messages again (unless they opted out in a workspace).`}
        confirmLabel="Remove"
        danger
        onClose={() => setRemoving(null)}
        onConfirm={async () => {
          if (removing) {
            await getApiClient().removeGlobalBlock(removing).catch(() => toast("error", "Could not remove."));
          }
          setRemoving(null);
          load();
        }}
      />
    </div>
  );
}
