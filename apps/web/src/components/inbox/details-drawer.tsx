"use client";

import { useState } from "react";
import { CalendarClock, Send } from "lucide-react";
import type { Contact, ContactList, FollowUp, Note } from "@sms/shared";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { Tabs } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { Toggle } from "@/components/ui/toggle";
import { useToast } from "@/components/ui/toast";
import { relative } from "@/lib/time";

export interface DetailsData {
  contact: Contact;
  notes: Note[];
  followUps: FollowUp[];
  lists: Array<Pick<ContactList, "id" | "name">>;
}

export function DetailsDrawer({
  open,
  onClose,
  data,
  onToggleBlock,
  onAddNote,
  onAddFollowUp,
}: {
  open: boolean;
  onClose: () => void;
  data: DetailsData | null;
  onToggleBlock: () => void;
  onAddNote: (body: string) => void;
  onAddFollowUp: (input: { note: string; dueAt: string }) => void;
}) {
  const [tab, setTab] = useState("profile");
  const [note, setNote] = useState("");
  const [fupNote, setFupNote] = useState("");
  const [fupDate, setFupDate] = useState(() => {
    const d = new Date(Date.now() + 86_400_000);
    return d.toISOString().slice(0, 10);
  });
  const toast = useToast();

  const c = data?.contact;
  const name = c ? `${c.firstName ?? ""} ${c.lastName ?? ""}`.trim() || c.phone : "";

  return (
    <Drawer open={open} onClose={onClose} title="Details" width={380}>
      {!c || !data ? (
        <p className="text-[13px] text-text-muted">Select a conversation first.</p>
      ) : (
        <div className="flex flex-col gap-4">
          <Tabs
            tabs={[
              { id: "profile", label: "Profile" },
              { id: "notes", label: "Notes" },
              { id: "followups", label: "Follow-ups" },
              { id: "history", label: "History" },
            ]}
            active={tab}
            onChange={setTab}
          />

          {tab === "profile" ? (
            <div className="flex flex-col gap-3">
              <div className="flex items-center gap-3">
                <Avatar name={name} size="lg" />
                <div>
                  <p className="text-[14px] font-medium">{name}</p>
                  <p className="font-mono text-[12px] text-text-muted">{c.phone}</p>
                </div>
              </div>
              {c.optedOut ? (
                <Badge variant="error">opted out — {c.optOutKeyword ?? "STOP"} · can never be bulk-messaged</Badge>
              ) : null}
              <div className="rounded-bubble border border-border-1 p-3">
                <Toggle checked={c.blocked} onChange={onToggleBlock} label="Block bulk & API messages" />
                <p className="mt-1 text-[11px] text-text-muted">
                  Our choice, reversible. They can still text the channel numbers.
                </p>
              </div>
              <Row label="Tags">{c.tags.length ? c.tags.map((t) => <Badge key={t}>{t}</Badge>) : "—"}</Row>
              <Row label="Consent">
                <span className="font-mono text-[12px]">
                  {c.consentSource ?? "none"} · {c.consentAt ? new Date(c.consentAt).toLocaleDateString() : "—"}
                </span>
              </Row>
            </div>
          ) : null}

          {tab === "notes" ? (
            <div className="flex flex-col gap-2">
              {data.notes.length === 0 ? <p className="text-[12px] text-text-muted">No notes yet.</p> : null}
              {data.notes
                .slice()
                .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
                .map((n) => (
                  <div key={n.id} className="rounded-bubble border border-border-1 p-2.5">
                    <p className="text-[11px] text-text-muted">
                      {n.authorName ?? "system"} · {relative(n.createdAt)}
                    </p>
                    <p className="mt-0.5 text-[13px] leading-relaxed">{n.body}</p>
                  </div>
                ))}
              <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder="Add a note… @mention a teammate" />
              <Button
                variant="primary"
                size="sm"
                disabled={!note.trim()}
                onClick={() => {
                  onAddNote(note.trim());
                  setNote("");
                  toast("success", "Note added.");
                }}
              >
                Add note
              </Button>
            </div>
          ) : null}

          {tab === "followups" ? (
            <div className="flex flex-col gap-2">
              {data.followUps.length === 0 ? <p className="text-[12px] text-text-muted">No follow-ups yet.</p> : null}
              {data.followUps
                .slice()
                .sort((a, b) => (a.dueAt < b.dueAt ? -1 : 1))
                .map((f) => (
                  <div key={f.id} className="rounded-bubble border border-border-1 p-2.5">
                    <p className="flex items-center gap-1.5 text-[11px]">
                      <CalendarClock size={12} className={new Date(f.dueAt) < new Date() ? "text-warning" : "text-text-muted"} />
                      <span className={new Date(f.dueAt) < new Date() ? "text-warning" : "text-text-muted"}>
                        due {relative(f.dueAt)}
                      </span>
                      {f.tags.map((t) => (
                        <Badge key={t}>{t}</Badge>
                      ))}
                    </p>
                    <p className="mt-0.5 text-[13px]">{f.note}</p>
                  </div>
                ))}
              <div className="flex flex-col gap-2 rounded-bubble border border-border-1 p-2.5">
                <Input value={fupNote} onChange={(e) => setFupNote(e.target.value)} placeholder="Follow-up note…" className="text-[13px]" />
                <Input type="date" value={fupDate} onChange={(e) => setFupDate(e.target.value)} className="text-[12px]" />
                <Button
                  variant="primary"
                  size="sm"
                  disabled={!fupNote.trim()}
                  onClick={() => {
                    onAddFollowUp({ note: fupNote.trim(), dueAt: new Date(`${fupDate}T09:00:00`).toISOString() });
                    setFupNote("");
                    toast("success", "Follow-up added.");
                  }}
                >
                  <Send size={12} /> Add follow-up
                </Button>
              </div>
            </div>
          ) : null}

          {tab === "history" ? (
            <div className="flex flex-col gap-2 text-[13px]">
              <Row label="Created on">
                <span className="font-mono text-[12px]">{new Date(c.createdAt).toLocaleDateString()}</span>
              </Row>
              <Row label="Lists">{data.lists.length ? data.lists.map((l) => <Badge key={l.id} variant="blue">{l.name}</Badge>) : "—"}</Row>
              <Row label="Opt-out">
                {c.optedOutAt ? (
                  <span className="text-error">{new Date(c.optedOutAt).toLocaleString()} · replied {c.optOutKeyword ?? "STOP"}</span>
                ) : (
                  "never"
                )}
              </Row>
              <Row label="Consent">
                <span className="font-mono text-[12px]">{c.consentSource ?? "none"}</span>
              </Row>
            </div>
          ) : null}
        </div>
      )}
    </Drawer>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 text-[13px]">
      <span className="text-text-secondary">{label}</span>
      <span className="flex flex-wrap items-center justify-end gap-1 text-right">{children}</span>
    </div>
  );
}
