"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Check, Paperclip, Search, Smile, X } from "lucide-react";
import type { Channel, Contact, Message } from "@sms/shared";
import { analyzeSms } from "@sms/shared";
import { ApiError, getApiClient } from "@/lib/api/client";
import { COUNTRIES, buildE164 } from "@/lib/countries";
import { hasPlaceholder, resolveTemplate } from "@/lib/template";
import { relative } from "@/lib/time";
import { useMe } from "@/components/shell/me-context";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { StatusText } from "@/components/ui/status-text";
import { Tabs } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/ui/toast";
import { TemplatePanel } from "@/components/templates/template-panel";

const EMOJI = ["👍", "🙏", "😊", "🎉", "👀", "✅", "❌", "📞", "📍", "🚚", "💡", "❤️", "⏰"];
const SEGMENT_COST = 0.0079;
type ComposeTab = "compose" | "scheduled" | "sent";

export function ComposeView() {
  const toast = useToast();
  const { me } = useMe();
  const [tab, setTab] = useState<ComposeTab>("compose");

  // data
  const [channels, setChannels] = useState<Channel[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [sent, setSent] = useState<Message[]>([]);
  const [scheduled, setScheduled] = useState<Message[]>([]);

  // form
  const [channelId, setChannelId] = useState("");
  const [mode, setMode] = useState<"existing" | "new">("existing");
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<Contact | null>(null);
  const [dial, setDial] = useState("+1");
  const [national, setNational] = useState("");
  const [newName, setNewName] = useState("");
  const [writeTab, setWriteTab] = useState("write");
  const [body, setBody] = useState("");
  const [mms, setMms] = useState(false);
  const [media, setMedia] = useState<{ url: string; name: string }[]>([]);
  const [signature, setSignature] = useState(true);
  const [scheduleAt, setScheduleAt] = useState("");
  const [scheduling, setScheduling] = useState(false);
  const [cancelId, setCancelId] = useState<string | null>(null);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  function loadBoxes() {
    getApiClient().listSent().then(setSent).catch(() => {});
    getApiClient().listScheduled().then(setScheduled).catch(() => {});
  }

  useEffect(() => {
    getApiClient()
      .listChannels()
      .then((cs) => {
        setChannels(cs);
        setChannelId((cur) => cur || cs[0]?.id || "");
      })
      .catch(() => {});
    getApiClient()
      .listContacts()
      .then((r) => setContacts(r.items))
      .catch(() => {});
    loadBoxes();
    // Live status progression (QUEUED → SENT → DELIVERED) refreshes the tabs.
    const off = getApiClient().onIncoming((e) => {
      if (e.type === "status") loadBoxes();
    });
    return off;
  }, []);

  // Recipient resolution
  const newNumber = buildE164(dial, national);
  const recipient: Contact | null = mode === "existing" ? picked : null;
  const recipientPhone = mode === "existing" ? (picked?.phone ?? null) : newNumber;
  const candidates = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return contacts
      .filter(
        (c) =>
          `${c.firstName ?? ""} ${c.lastName ?? ""}`.toLowerCase().includes(q) ||
          c.phone.toLowerCase().includes(q),
      )
      .slice(0, 6);
  }, [contacts, query]);

  const refused =
    recipient?.optedOut ? `${recipient.phone} replied STOP — opted-out numbers can never be messaged.`
    : recipient?.blocked ? `${recipient.phone} is blocked. Unblock the contact first.`
    : null;

  const analysis = analyzeSms(body);
  const placeholderProblem = hasPlaceholder(body);
  const finalBody = signature && me?.signature ? `${body.trim()}\n${me.signature}` : body.trim();
  const canSendNow =
    !refused && !!recipientPhone && body.trim() && !placeholderProblem && !!channelId;
  const canSchedule = canSendNow && !!scheduleAt;

  function send(scheduledAt?: string) {
    if (!recipientPhone) return;
    getApiClient()
      .composeSend({
        channelId,
        to: recipientPhone,
        name: mode === "new" ? newName || undefined : undefined,
        body: finalBody,
        mediaUrls: mms ? media.map((m) => m.url) : [],
        scheduledAt,
      })
      .then(() => {
        if (scheduledAt) {
          toast("success", `Scheduled for ${new Date(scheduledAt).toLocaleString()} (mock).`);
          setTab("scheduled");
        } else {
          toast("success", "Message sent.");
          setTab("sent");
        }
        setBody("");
        setMedia([]);
        setPicked(null);
        setNational("");
        setNewName("");
        setScheduleAt("");
        loadBoxes();
      })
      .catch((e) => toast("error", e instanceof ApiError ? e.message : "Could not send."));
  }

  function attach(f: File | undefined) {
    if (!f) return;
    setMedia([{ url: URL.createObjectURL(f), name: f.name }]);
  }

  return (
    <div className="flex flex-col gap-4">
      <Tabs
        tabs={[
          { id: "compose", label: "Compose" },
          { id: "scheduled", label: `Scheduled (${scheduled.length})` },
          { id: "sent", label: `Sent (${sent.length})` },
        ]}
        active={tab}
        onChange={(t) => setTab(t as ComposeTab)}
      />

      {tab === "compose" ? (
        <div className="flex items-start gap-4">
          {/* Channel picker */}
          <section className="w-64 shrink-0 rounded-bubble border border-border-1 bg-panel">
            <header className="flex h-11 items-center border-b border-border-1 px-3">
              <h2 className="text-[13px] font-semibold">Sending channel</h2>
            </header>
            <div className="flex flex-col p-2">
              {channels.map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => setChannelId(ch.id)}
                  className={`flex items-center gap-2.5 rounded-btn px-2.5 py-2 text-left transition-colors ${
                    channelId === ch.id ? "bg-selected-row" : "hover:bg-cloud-grey"
                  }`}
                >
                  <span className={`size-2 shrink-0 rounded-full ${channelId === ch.id ? "bg-blue-strong" : "bg-border-3"}`} />
                  <span>
                    <span className="block text-[13px] leading-4">{ch.name}</span>
                    <span className="block font-mono text-[11px] leading-4 text-text-muted">
                      {ch.number ?? "Messaging Service"}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          </section>

          {/* Form */}
          <section className="min-w-0 flex-1 rounded-bubble border border-border-1 bg-panel">
            <header className="flex h-11 items-center justify-between border-b border-border-1 px-3">
              <h2 className="text-[13px] font-semibold">New message</h2>
              <button type="button" className="text-[12px] text-blue-strong hover:underline" onClick={() => setTab("sent")}>
                Sent messages →
              </button>
            </header>
            <div className="flex flex-col gap-3 p-4">
              {/* Recipient */}
              <div className="flex gap-2">
                <Button variant={mode === "existing" ? "secondary" : "ghost"} size="sm" onClick={() => setMode("existing")}>
                  Existing contact
                </Button>
                <Button variant={mode === "new" ? "secondary" : "ghost"} size="sm" onClick={() => setMode("new")}>
                  New number
                </Button>
              </div>

              {mode === "existing" ? (
                <div className="relative">
                  <label className="flex flex-col gap-1 text-[13px] text-text-secondary">
                    Find by name or number
                    <div className="relative">
                      <Search size={13} className="absolute top-2.5 left-2.5 text-text-muted" />
                      <Input value={query} onChange={(e) => { setQuery(e.target.value); setPicked(null); }} placeholder="Ava Carter or +1555…" className="pl-7" />
                    </div>
                  </label>
                  {candidates.length > 0 && !picked ? (
                    <div className="absolute z-20 mt-1 w-full rounded-bubble border border-border-1 bg-panel py-1">
                      {candidates.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          className="flex w-full items-center justify-between px-3 py-1.5 text-left text-[13px] hover:bg-cloud-grey"
                          onClick={() => {
                            setPicked(c);
                            setQuery(`${c.firstName ?? ""} ${c.lastName ?? ""}`.trim());
                          }}
                        >
                          <span>{`${c.firstName ?? ""} ${c.lastName ?? ""}`.trim()}</span>
                          <span className="font-mono text-[12px] text-text-muted">{c.phone}</span>
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              ) : (
                <div className="flex items-end gap-2">
                  <label className="w-40 shrink-0">
                    <span className="mb-1 block text-[13px] text-text-secondary">Country code</span>
                    <Select value={dial} onChange={(e) => setDial(e.target.value)} className="text-[13px]">
                      {COUNTRIES.map((c) => (
                        <option key={c.code} value={c.dial}>{c.name} ({c.dial})</option>
                      ))}
                    </Select>
                  </label>
                  <label className="flex-1">
                    <span className="mb-1 block text-[13px] text-text-secondary">Number</span>
                    <Input value={national} onChange={(e) => setNational(e.target.value)} placeholder="2015550123" className="font-mono" />
                  </label>
                  <label className="flex-1">
                    <span className="mb-1 block text-[13px] text-text-secondary">Name (optional)</span>
                    <Input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Ava Carter" />
                  </label>
                </div>
              )}

              {/* Recipient state */}
              {refused ? (
                <p className="flex items-center gap-1.5 rounded-btn bg-error/10 px-3 py-2 text-[12px] text-error">
                  <AlertTriangle size={13} /> {refused}
                </p>
              ) : recipientPhone ? (
                <p className="flex items-center gap-1.5 text-[12px] text-text-secondary">
                  <Check size={13} className="text-blue-strong" />
                  To <span className="font-mono">{recipientPhone}</span>
                  {mode === "new" ? <Badge>new contact will be created</Badge> : null}
                </p>
              ) : null}

              {/* Write / Preview */}
              <Tabs
                tabs={[{ id: "write", label: "Write" }, { id: "preview", label: "Preview" }]}
                active={writeTab}
                onChange={setWriteTab}
              />

              {writeTab === "write" ? (
                <>
                  <Textarea
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                    onKeyDown={(e) => {
                      if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && canSendNow) send();
                    }}
                    rows={5}
                    placeholder="Write the message… (Ctrl+Enter to send)"
                  />
                  {signature && me?.signature ? (
                    <p className="-mt-1 text-[12px] text-text-muted italic">{me.signature}</p>
                  ) : null}
                </>
              ) : (
                <div className="flex justify-end">
                  <div className="max-w-[75%] rounded-bubble border border-bubble-border bg-bubble px-3 py-2 text-[13px] leading-relaxed whitespace-pre-wrap">
                    {resolveTemplate(body, { first_name: recipient?.firstName ?? null, customer_name: recipient ? `${recipient.firstName ?? ""} ${recipient.lastName ?? ""}`.trim() : null, business_name: "Team SMS" }) || "…"}
                    {signature && me?.signature ? <span className="mt-1 block text-text-muted italic">{me.signature}</span> : null}
                  </div>
                </div>
              )}

              {placeholderProblem ? (
                <p className="text-[12px] text-warning">
                  Unfilled [placeholder] in the message — fill it before sending.
                </p>
              ) : null}

              {/* Media */}
              {mms && media.length > 0 ? (
                <div className="flex items-center gap-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={media[0].url} alt={media[0].name} className="size-16 rounded-[6px] border border-border-1 object-cover" />
                  <IconButtonSmall label="Remove attachment" onClick={() => setMedia([])} />
                </div>
              ) : null}

              {/* Counter + actions */}
              <div className="flex flex-wrap items-center gap-3">
                <div className="relative">
                  <button
                    type="button"
                    aria-label="Emoji"
                    className="inline-flex size-8 items-center justify-center rounded-btn text-text-secondary hover:bg-border-2"
                    onClick={() => setEmojiOpen((v) => !v)}
                  >
                    <Smile size={16} />
                  </button>
                  {emojiOpen ? (
                    <div className="absolute bottom-9 left-0 z-30 w-48 rounded-bubble border border-border-1 bg-panel p-2">
                      <div className="grid grid-cols-7 gap-0.5">
                        {EMOJI.map((e) => (
                          <button key={e} type="button" className="rounded-[4px] p-0.5 text-[15px] hover:bg-cloud-grey" onClick={() => { setBody((b) => `${b}${e}`); setEmojiOpen(false); }}>
                            {e}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>
                <Checkbox
                  label="MMS"
                  checked={mms}
                  onChange={(e) => {
                    setMms(e.target.checked);
                    if (!e.target.checked) setMedia([]);
                  }}
                />
                {mms ? (
                  <Button variant="secondary" size="sm" onClick={() => fileRef.current?.click()}>
                    <Paperclip size={12} /> Attach image or video
                  </Button>
                ) : null}
                <input ref={fileRef} type="file" accept="image/*,video/*" className="hidden" onChange={(e) => attach(e.target.files?.[0])} />
                <Checkbox label="Signature" checked={signature} onChange={(e) => setSignature(e.target.checked)} />

                <span className="ml-auto font-mono text-[11px] text-text-muted">
                  {analysis.segments} segment{analysis.segments === 1 ? "" : "s"} · {analysis.encoding === "GSM7" ? "GSM-7" : "Unicode"} · {analysis.length} chars · est. ${(analysis.segments * SEGMENT_COST).toFixed(2)}
                </span>
              </div>

              <div className="flex items-end gap-2 border-t border-border-1 pt-3">
                <Button variant="primary" disabled={!canSendNow} onClick={() => send()}>
                  Send now
                </Button>
                <Button
                  variant={scheduling ? "primary" : "secondary"}
                  onClick={() => {
                    if (scheduling && canSchedule) {
                      send(scheduleAt);
                      setScheduling(false);
                    } else {
                      setScheduling((v) => !v);
                    }
                  }}
                  disabled={!scheduling && !canSendNow}
                >
                  <CalendarIcon /> {scheduling ? `Schedule for ${scheduleAt ? new Date(scheduleAt).toLocaleString() : "…"}` : "Schedule"}
                </Button>
                {scheduling ? (
                  <Input type="datetime-local" value={scheduleAt} onChange={(e) => setScheduleAt(e.target.value)} className="w-56" />
                ) : null}
              </div>
            </div>
          </section>

          <TemplatePanel
            contact={recipient}
            onInsert={(filled) => {
              setBody(filled);
              setWriteTab("write");
            }}
          />
        </div>
      ) : null}

      {tab === "scheduled" ? (
        <section className="rounded-bubble border border-border-1 bg-panel">
          <header className="flex h-11 items-center border-b border-border-1 px-3">
            <h2 className="text-[13px] font-semibold">Scheduled messages</h2>
          </header>
          <div className="p-2">
            {scheduled.length === 0 ? (
              <p className="px-3 py-6 text-center text-[12px] text-text-muted">Nothing scheduled.</p>
            ) : (
              scheduled.map((m) => (
                <div key={m.id} className="flex items-center gap-3 border-b border-border-2 px-3 py-2 last:border-0">
                  <span className="w-32 font-mono text-[12px]">{m.to}</span>
                  <span className="min-w-0 flex-1 truncate text-[13px]">{m.body}</span>
                  <span className="font-mono text-[12px] text-text-secondary">
                    {m.scheduledAt ? new Date(m.scheduledAt).toLocaleString() : ""}
                  </span>
                  <Button variant="secondary" size="sm" onClick={() => setCancelId(m.id)}>Cancel</Button>
                </div>
              ))
            )}
          </div>
        </section>
      ) : null}

      {tab === "sent" ? (
        <section className="rounded-bubble border border-border-1 bg-panel">
          <header className="flex h-11 items-center border-b border-border-1 px-3">
            <h2 className="text-[13px] font-semibold">Sent messages</h2>
          </header>
          <div className="p-2">
            {sent.length === 0 ? (
              <p className="px-3 py-6 text-center text-[12px] text-text-muted">Nothing sent yet.</p>
            ) : (
              sent.map((m) => (
                <div key={m.id} className="flex items-center gap-3 border-b border-border-2 px-3 py-2 last:border-0">
                  <span className="w-32 font-mono text-[12px]">{m.to}</span>
                  <span className="min-w-0 flex-1 truncate text-[13px]">{m.body}</span>
                  <StatusText status={m.status} />
                  <span className="w-20 text-right font-mono text-[11px] text-text-muted" title={m.createdAt}>
                    {relative(m.createdAt)}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>
      ) : null}

      <ConfirmDialog
        open={cancelId !== null}
        title="Cancel scheduled message"
        description="This message will not be sent. This cannot be undone."
        confirmLabel="Cancel message"
        danger
        onClose={() => setCancelId(null)}
        onConfirm={() =>
          cancelId &&
          getApiClient()
            .cancelScheduled(cancelId)
            .then(() => {
              setCancelId(null);
              toast("success", "Scheduled message cancelled.");
              loadBoxes();
            })
            .catch(() => toast("error", "Could not cancel."))
        }
      />
    </div>
  );
}

function IconButtonSmall({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="inline-flex size-8 items-center justify-center rounded-btn text-text-secondary hover:bg-border-2"
    >
      <X size={15} />
    </button>
  );
}

function CalendarIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" className="inline">
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M8 3v4M16 3v4M3 10h18" />
    </svg>
  );
}
