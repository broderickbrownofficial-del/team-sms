"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Download, FolderPlus, Import, ListPlus, Ban, CircleCheck, MoreHorizontal } from "lucide-react";
import type { Contact, ContactList, Segment } from "@sms/shared";
import { ApiError, getApiClient, takeStashedPath, siteBase as sb } from "@/lib/api/client";
import { downloadCsv, toCsv } from "@sms/ui/import-file";
import { Badge } from "@sms/ui";
import { Button } from "@sms/ui";
import { ConfirmDialog } from "@sms/ui";
import { DataTable } from "@sms/ui";
import { Input } from "@sms/ui";
import { Modal } from "@sms/ui";
import { Select } from "@sms/ui";
import { Tabs } from "@sms/ui";
import { Toggle } from "@sms/ui";
import { useToast } from "@sms/ui";
import { ContactDrawer } from "./contact-drawer";
import { ImportWizard } from "./import-wizard";
import { SegmentBuilder } from "./segment-builder";

export function ContactsView() {
  const toast = useToast();
  const router = useRouter();
  const params = useParams();
  // /contacts/lists/<listId> — every view has its own URL.
  const path = Array.isArray(params.path) ? params.path : [];
  const urlListId = path[0] === "lists" ? path[1] : null;
  const urlSegmentId = path[0] === "segments" ? path[1] : null;
  const [sideTab, setSideTab] = useState(urlSegmentId ? "segments" : "lists");
  const [lists, setLists] = useState<ContactList[]>([]);
  const [segments, setSegments] = useState<Segment[]>([]);
  const [activeList, setActiveList] = useState<string | null>(urlListId ?? null);
  const [activeSegment, setActiveSegment] = useState<Segment | null>(null);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [tags, setTags] = useState<string[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [drawerId, setDrawerId] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [builderOpen, setBuilderOpen] = useState(false);
  const [listName, setListName] = useState("");
  const [creatingList, setCreatingList] = useState(false);
  const [bulkMenuOpen, setBulkMenuOpen] = useState(false);
  const [addToListOpen, setAddToListOpen] = useState(false);
  const [bulkListId, setBulkListId] = useState("");
  const [bulkConfirm, setBulkConfirm] = useState<"block" | "unblock" | null>(null);

  const load = useCallback(() => {
    const once = <T,>(call: () => Promise<T>, set: (v: T) => void) =>
      call().then(set).catch(() => call().then(set).catch(() => {}));
    once(() => getApiClient().listLists(), setLists);
    once(() => getApiClient().listSegments(), setSegments);
    once(() => getApiClient().listContacts(), (r) => {
      setContacts(r.items);
      setTags(Array.from(new Set(r.items.flatMap((c) => c.tags))).sort());
    });
  }, []);

  useEffect(load, [load]);

  // Static-hosting deep links: the 404 stub stashes /contacts/lists|segments/<id>.
  useEffect(() => {
    const stash = takeStashedPath("/contacts/");
    if (!stash) return;
    const [, , kind, id] = stash.split("/");
    if (!id) return;
    if (kind === "lists") {
      setSideTab("lists");
      setActiveSegment(null);
      setActiveList(id);
    } else if (kind === "segments") {
      setSideTab("segments");
      setActiveList(null);
      getApiClient()
        .listSegments()
        .then((segs) => setActiveSegment(segs.find((s) => s.id === id) ?? null))
        .catch(() => {});
    }
    const siteBase = sb();
    window.history.replaceState(null, "", `${siteBase}/contacts/${kind}/${id}/`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Selection follows the URL.
  useEffect(() => {
    if (urlSegmentId) {
      setActiveList(null);
      getApiClient()
        .listSegments()
        .then((segs) => setActiveSegment(segs.find((s) => s.id === urlSegmentId) ?? null))
        .catch(() => {});
    } else if (urlListId) {
      setActiveSegment(null);
      setActiveList(urlListId);
    } else {
      setActiveList(null);
      setActiveSegment(null);
    }
  }, [urlListId, urlSegmentId]);

  const filtered = contacts.filter((c) => {
    if (activeList) return c.listIds.includes(activeList);
    if (activeSegment) {
      const f = activeSegment.filters;
      if (f.listId && !c.listIds.includes(f.listId)) return false;
      if (f.tag && !c.tags.includes(f.tag)) return false;
      if (f.customFieldKey && (c.customFields[f.customFieldKey] ?? "") !== (f.customFieldValue ?? "")) return false;
    }
    return true;
  });

  const drawerContact = contacts.find((c) => c.id === drawerId) ?? null;
  const total = activeList || activeSegment ? filtered.length : contacts.length;
  const heading = activeList ? (lists.find((l) => l.id === activeList)?.name ?? "") : activeSegment ? activeSegment.name : "All contacts";

  function run(promise: Promise<unknown>, success: string): Promise<void> {
    return promise
      .then(() => {
        toast("success", success);
        load();
      })
      .catch((e) => toast("error", e instanceof ApiError ? e.message : "Something went wrong."));
  }

  function exportCsv(selectedOnly = false) {
    const rows = (selectedOnly ? filtered.filter((c) => selected.has(c.id)) : filtered).map((c) => ({
      name: `${c.firstName ?? ""} ${c.lastName ?? ""}`.trim(),
      phone: c.phone,
      tags: c.tags.join(" "),
      blocked: c.blocked ? "yes" : "no",
      opted_out: c.optedOut ? "yes" : "no",
      consent_source: c.consentSource ?? "",
      consent_date: c.consentAt?.slice(0, 10) ?? "",
      created_on: c.createdAt.slice(0, 10),
      ...c.customFields,
    }));
    if (rows.length === 0) {
      toast("info", "Nothing to export.");
      return;
    }
    downloadCsv("contacts-export.csv", toCsv(rows));
    toast("success", `Exported ${rows.length} contacts (opens in Excel).`);
  }

  return (
    <div className="flex items-start gap-6">
      {/* Lists / Segments column */}
      <aside className="sticky top-6 flex w-56 shrink-0 flex-col gap-1 rounded-bubble border border-border-1 bg-panel p-3">
        <Tabs
          tabs={[
            { id: "lists", label: "Lists" },
            { id: "segments", label: "Segments" },
          ]}
          active={sideTab}
          onChange={setSideTab}
        />
        <button
          type="button"
          className={`mt-2 rounded-btn px-2.5 py-1.5 text-left text-[13px] transition-colors ${
            !activeList && !activeSegment ? "bg-selected-row font-medium" : "hover:bg-cloud-grey"
          }`}
          onClick={() => {
            setActiveList(null);
            setActiveSegment(null);
            router.push("/contacts", { scroll: false });
          }}
        >
          All contacts <span className="ml-1 font-mono text-[11px] text-text-muted">{contacts.length}</span>
        </button>

        {sideTab === "lists" ? (
          <>
            {lists.map((l) => (
              <button
                key={l.id}
                type="button"
                className={`flex items-center justify-between rounded-btn px-2.5 py-1.5 text-left text-[13px] transition-colors ${
                  activeList === l.id ? "bg-selected-row font-medium" : "hover:bg-cloud-grey"
                }`}
                onClick={() => {
                  setActiveList(l.id);
                  setActiveSegment(null);
                  router.push(`/contacts/lists/${l.id}`, { scroll: false });
                }}
              >
                <span className="truncate">{l.name}</span>
                <span className="font-mono text-[11px] text-text-muted">{l.contactCount}</span>
              </button>
            ))}
            {creatingList ? (
              <div className="flex flex-col gap-1.5 rounded-btn border border-border-1 p-2">
                <Input
                  value={listName}
                  onChange={(e) => setListName(e.target.value)}
                  placeholder="List name"
                  className="text-[13px]"
                  autoFocus
                  onKeyDown={(e) => e.key === "Enter" && listName.trim() && setCreatingList(true) === undefined}
                />
                <div className="flex gap-1.5">
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={!listName.trim()}
                    onClick={() =>
                      run(getApiClient().createList(listName.trim()), "List created.").then(() => {
                        setCreatingList(false);
                        setListName("");
                      })
                    }
                  >
                    Create
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => setCreatingList(false)}>
                    Cancel
                  </Button>
                </div>
              </div>
            ) : (
              <Button variant="secondary" size="sm" className="self-start" onClick={() => setCreatingList(true)}>
                <FolderPlus size={12} /> Create a new list
              </Button>
            )}
          </>
        ) : (
          <>
            {segments.map((s) => (
              <div
                key={s.id}
                className={`group flex items-center justify-between gap-1 rounded-btn px-2.5 py-1.5 text-left text-[13px] transition-colors ${
                  activeSegment?.id === s.id ? "bg-selected-row font-medium" : "hover:bg-cloud-grey"
                }`}
              >
                <button
                  type="button"
                  className="min-w-0 flex-1 truncate text-left"
                  onClick={() => {
                    setActiveSegment(s);
                    setActiveList(null);
                    router.push(`/contacts/segments/${s.id}`, { scroll: false });
                  }}
                >
                  {s.name}
                  <span className="ml-1.5 font-mono text-[11px] text-text-muted">{s.contactCount ?? ""}</span>
                </button>
                <button
                  type="button"
                  aria-label={`Delete ${s.name}`}
                  className="hidden text-text-muted hover:text-error group-hover:block"
                  onClick={() =>
                    run(getApiClient().deleteSegment(s.id), "Segment deleted.").then(() => {
                      if (activeSegment?.id === s.id) setActiveSegment(null);
                    })
                  }
                >
                  ✕
                </button>
              </div>
            ))}
            {segments.length === 0 ? <p className="px-2 py-2 text-[12px] text-text-muted">No segments yet.</p> : null}
            <Button variant="secondary" size="sm" className="self-start" onClick={() => setBuilderOpen(true)}>
              New segment
            </Button>
          </>
        )}
      </aside>

      {/* Table */}
      <section className="min-w-0 flex-1 rounded-bubble border border-border-1 bg-panel">
        <header className="flex h-12 items-center justify-between border-b border-border-1 px-4">
          <h1 className="text-[15px] font-semibold">{heading}</h1>
          <span className="font-mono text-[12px] text-text-muted">{total} records</span>
        </header>

        <div className="p-4">
          <DataTable
            rows={filtered}
            rowKey={(c) => c.id}
            pageSize={12}
            selectable
            selected={selected}
            onSelectedChange={setSelected}
            columnFilters
            toolbar={
              <>
                {selected.size > 0 ? (
                  <div className="relative">
                    <Button variant="secondary" size="sm" onClick={() => setBulkMenuOpen((v) => !v)}>
                      <MoreHorizontal size={13} /> {selected.size} selected
                    </Button>
                    {bulkMenuOpen ? (
                      <div className="absolute z-30 mt-1 w-52 rounded-bubble border border-border-1 bg-panel py-1">
                        <MenuItem icon={<ListPlus size={14} />} label="Add to list…" onClick={() => { setBulkMenuOpen(false); setAddToListOpen(true); }} />
                        <MenuItem icon={<Ban size={14} />} label="Block selected" onClick={() => { setBulkMenuOpen(false); setBulkConfirm("block"); }} />
                        <MenuItem icon={<CircleCheck size={14} />} label="Unblock selected" onClick={() => { setBulkMenuOpen(false); setBulkConfirm("unblock"); }} />
                        <MenuItem icon={<Download size={14} />} label="Export selected (CSV)" onClick={() => { setBulkMenuOpen(false); exportCsv(true); }} />
                      </div>
                    ) : null}
                  </div>
                ) : null}
                <Button variant="secondary" size="sm" onClick={() => exportCsv(false)}>
                  <Download size={13} /> Export to Excel
                </Button>
                <Button variant="primary" size="sm" onClick={() => setImportOpen(true)}>
                  <Import size={13} /> Import contacts
                </Button>
              </>
            }
            columns={[
              {
                key: "name",
                header: "Name",
                sortable: true,
                value: (c) => `${c.firstName ?? ""} ${c.lastName ?? ""}`.trim(),
                render: (c) => (
                  <span className="flex items-center gap-2">
                    <span className={`${c.optedOut ? "text-text-muted" : ""}`}>
                      {`${c.firstName ?? ""} ${c.lastName ?? ""}`.trim() || "—"}
                    </span>
                    {c.optedOut ? <Badge variant="error">opted out</Badge> : null}
                  </span>
                ),
              },
              {
                key: "phone",
                header: "Phone number",
                sortable: true,
                value: (c) => c.phone,
                render: (c) => <span className="font-mono text-[12px]">{c.phone}</span>,
              },
              {
                key: "fields",
                header: "Extra fields",
                value: (c) => Object.entries(c.customFields).map(([k, v]) => `${k}:${v}`).join(" "),
                render: (c) => (
                  <span className="flex flex-wrap gap-1">
                    {Object.entries(c.customFields).slice(0, 3).map(([k, v]) => (
                      <Badge key={k} mono>{k}: {v}</Badge>
                    ))}
                  </span>
                ),
              },
              {
                key: "tags",
                header: "Tags",
                value: (c) => c.tags.join(" "),
                render: (c) => (
                  <span className="flex flex-wrap gap-1">
                    {c.tags.map((t) => <Badge key={t} variant="blue">{t}</Badge>)}
                  </span>
                ),
              },
              {
                key: "blocked",
                header: "Blocked?",
                value: (c) => (c.blocked ? "yes" : "no"),
                render: (c) => (
                  <Toggle checked={c.blocked} onChange={() => run(getApiClient().updateContact(c.id, { blocked: !c.blocked }), c.blocked ? "Contact unblocked." : "Contact blocked.")} />
                ),
              },
              {
                key: "created",
                header: "Created on",
                sortable: true,
                align: "right",
                value: (c) => c.createdAt,
                render: (c) => <span className="font-mono text-[12px]">{c.createdAt.slice(0, 10)}</span>,
              },
              {
                key: "edit",
                header: "",
                align: "right",
                render: (c) => (
                  <Button variant="ghost" size="sm" onClick={() => setDrawerId(c.id)}>
                    Edit
                  </Button>
                ),
              },
            ]}
          />
        </div>
      </section>

      <ContactDrawer
        open={drawerId !== null}
        contact={drawerContact}
        lists={lists}
        onClose={() => setDrawerId(null)}
        onSaved={load}
      />

      <ImportWizard open={importOpen} lists={lists} onClose={() => setImportOpen(false)} onImported={load} />

      <SegmentBuilder open={builderOpen} lists={lists} tags={tags} onClose={() => setBuilderOpen(false)} onSaved={load} />

      {/* Bulk: add to list */}
      <Modal
        open={addToListOpen}
        onClose={() => setAddToListOpen(false)}
        title={`Add ${selected.size} contact${selected.size === 1 ? "" : "s"} to list`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setAddToListOpen(false)}>Cancel</Button>
            <Button
              variant="primary"
              disabled={!bulkListId}
              onClick={() =>
                run(getApiClient().addContactsToList(bulkListId, Array.from(selected)), "Added to list.").then(() => {
                  setAddToListOpen(false);
                  setSelected(new Set());
                })
              }
            >
              Add
            </Button>
          </>
        }
      >
        <label className="flex flex-col gap-1 text-[13px] text-text-secondary">
          List
          <Select value={bulkListId} onChange={(e) => setBulkListId(e.target.value)}>
            <option value="" disabled>Choose a list…</option>
            {lists.map((l) => (
              <option key={l.id} value={l.id}>{l.name}</option>
            ))}
          </Select>
        </label>
      </Modal>

      <ConfirmDialog
        open={bulkConfirm !== null}
        title={bulkConfirm === "block" ? "Block selected" : "Unblock selected"}
        description={
          bulkConfirm === "block"
            ? "Blocked contacts cannot receive bulk or API messages. You can unblock them any time."
            : "Selected contacts will be able to receive bulk messages again."
        }
        confirmLabel={bulkConfirm === "block" ? "Block" : "Unblock"}
        danger={bulkConfirm === "block"}
        onClose={() => setBulkConfirm(null)}
        onConfirm={() => {
          const ids = Array.from(selected);
          Promise.all(ids.map((id) => getApiClient().updateContact(id, { blocked: bulkConfirm === "block" })))
            .then(() => {
              toast("success", `${ids.length} contact${ids.length === 1 ? "" : "s"} updated.`);
              setBulkConfirm(null);
              setSelected(new Set());
              load();
            })
            .catch(() => toast("error", "Could not update contacts."));
        }}
      />
    </div>
  );
}

function MenuItem({ icon, label, onClick }: { icon: React.ReactNode; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[13px] hover:bg-cloud-grey">
      {icon} {label}
    </button>
  );
}
