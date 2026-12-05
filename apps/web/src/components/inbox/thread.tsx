"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useMotionPrefs } from "@sms/ui";
import {
  Archive,
  ArchiveRestore,
  Ban,
  Check,
  Info,
  MoreHorizontal,
  RotateCcw,
  Trash2,
  UserPlus,
} from "lucide-react";
import type { Contact, Conversation, Membership, Message, Note } from "@sms/shared";
import { Badge } from "@sms/ui";
import { Button } from "@sms/ui";
import { IconButton } from "@sms/ui";
import { Modal } from "@sms/ui";
import { Select } from "@sms/ui";
import { StatusText } from "@sms/ui";
import { clock, dayLabel, relative, theirTime } from "@sms/ui/time";

export interface ThreadProps {
  data: {
    conversation: Conversation;
    contact: Contact;
    messages: Message[];
    notes: Note[];
    nextFollowUpDue?: string | null;
  } | null;
  members: Membership[];
  view: "INBOX" | "ARCHIVED" | "TRASH";
  onAssign: (userId: string | null) => void;
  onSetStatus: (status: "INBOX" | "ARCHIVED" | "TRASH") => void;
  onOpenDetails: () => void;
  onToggleBlock: () => void;
  onRetry: (messageId: string) => void;
}

type Item =
  | { kind: "message"; at: string; message: Message }
  | { kind: "note"; at: string; note: Note };

export function Thread(p: ThreadProps) {
  const [assignOpen, setAssignOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const { reduced } = useMotionPrefs();
  const osReduced = useReducedMotion() ?? false;
  const animate = !(reduced || osReduced);
  const mountedRef = useRef(false);
  const itemsSeenRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  const data = p.data;
  // Reset per-conversation "seen" markers when switching conversations.
  useEffect(() => {
    itemsSeenRef.current = new Set((data?.messages ?? []).map((m) => m.id));
    mountedRef.current = !!data;
  }, [data?.conversation.id]);  // eslint-disable-line react-hooks/exhaustive-deps

  const convId = data?.conversation.id ?? null;
  const msgCount = data?.messages.length ?? 0;
  const prevConvRef = useRef<string | null>(null);
  useEffect(() => {
    // Open: jump straight to the newest message. New messages: glide.
    const instant = prevConvRef.current !== convId;
    prevConvRef.current = convId;
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: instant || !animate ? "auto" : "smooth" });
  }, [msgCount, convId, animate]);

  if (!data) {
    return (
      <div className="flex min-h-0 flex-1 items-center justify-center text-[13px] text-text-muted">
        Select a conversation from the list.
      </div>
    );
  }

  const { conversation: c, contact, messages, notes } = data;
  const assignee = p.members.find((m) => m.user.id === c.assignedToUserId)?.user.displayName;

  const items: Item[] = [
    ...messages.map((m) => ({ kind: "message" as const, at: m.createdAt, message: m })),
    ...notes.map((n) => ({ kind: "note" as const, at: n.createdAt, note: n })),
  ].sort((a, b) => (a.at < b.at ? -1 : 1));

  let lastDay = "";

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      {/* Header — 52px per DESIGN.md */}
      <header className="flex h-[52px] shrink-0 items-center gap-3 border-b border-border-1 bg-panel px-4">
        <div className="min-w-0">
          <h2 className="truncate text-[14px] font-semibold leading-4">
            {`${contact.firstName ?? ""} ${contact.lastName ?? ""}`.trim() || contact.phone}
          </h2>
          <p className="truncate font-mono text-[11px] leading-4 text-text-muted">{contact.phone}</p>
        </div>
        {assignee ? <Badge variant="blue">{assignee}</Badge> : null}
        <span className="ml-auto flex items-center gap-1">
          <IconButton label="Assign" onClick={() => setAssignOpen(true)}>
            <UserPlus size={16} />
          </IconButton>
          {p.view === "INBOX" ? (
            <IconButton label="Archive (E)" onClick={() => p.onSetStatus("ARCHIVED")}>
              <Archive size={16} />
            </IconButton>
          ) : (
            <IconButton label="Restore to inbox" onClick={() => p.onSetStatus("INBOX")}>
              <ArchiveRestore size={16} />
            </IconButton>
          )}
          <IconButton label="Details (I)" active={false} onClick={p.onOpenDetails}>
            <Info size={16} />
          </IconButton>
          <div className="relative" ref={menuRef}>
            <IconButton label="More" onClick={() => setMenuOpen((v) => !v)}>
              <MoreHorizontal size={16} />
            </IconButton>
            {menuOpen ? (
              <div className="absolute right-0 z-40 mt-1 w-56 rounded-bubble border border-border-1 bg-panel py-1">
                {p.view !== "TRASH" ? (
                  <MenuRow
                    icon={<Trash2 size={14} />}
                    label="Move to trash"
                    onClick={() => {
                      setMenuOpen(false);
                      p.onSetStatus("TRASH");
                    }}
                  />
                ) : (
                  <MenuRow
                    icon={<ArchiveRestore size={14} />}
                    label="Restore to inbox"
                    onClick={() => {
                      setMenuOpen(false);
                      p.onSetStatus("INBOX");
                    }}
                  />
                )}
                <MenuRow
                  icon={<Ban size={14} />}
                  label={contact.blocked ? "Unblock bulk & API" : "Block bulk & API messages"}
                  onClick={() => {
                    setMenuOpen(false);
                    p.onToggleBlock();
                  }}
                />
              </div>
            ) : null}
          </div>
        </span>
      </header>

      {/* Context strip: tags, local time, consent, next follow-up */}
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border-1 bg-panel px-4 py-1.5 text-[12px] text-text-secondary">
        {contact.tags.map((t) => (
          <Badge key={t}>{t}</Badge>
        ))}
        <span className="inline-flex items-center gap-1">
          Their time <span className="font-mono">{theirTime(contact.phone)}</span>
        </span>
        {contact.optedOut ? (
          <Badge variant="error">opted out ({contact.optOutKeyword ?? "STOP"})</Badge>
        ) : (
          <span>
            consent: <span className="font-mono text-[11px]">{contact.consentSource ?? "none"}</span>
          </span>
        )}
        {p.data?.nextFollowUpDue ? (
          <span className="text-warning">
            follow-up {relative(p.data.nextFollowUpDue)}
          </span>
        ) : null}
      </div>

      {/* Messages */}
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        <div className="mx-auto flex max-w-[760px] flex-col gap-1">
          {items.map((item, i) => {
            const day = dayLabel(item.at);
            const showDay = day !== lastDay;
            lastDay = day;
            const isNew = animate && item.kind === "message" && !itemsSeenRef.current.has(item.message.id);
            if (item.kind === "message") itemsSeenRef.current.add(item.message.id);
            return (
              <motion.div
                key={`${item.kind}-${item.at}-${i}`}
                className="flex flex-col"
                initial={isNew ? { opacity: 0, y: 16 } : false}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25, ease: "easeOut" }}
              >
                {showDay ? (
                  <div className="my-3 flex items-center justify-center">
                    <span className="rounded-full bg-border-2 px-2.5 py-0.5 font-mono text-[10px] text-text-secondary">
                      {day}
                    </span>
                  </div>
                ) : null}
                {item.kind === "note" ? (
                  <NoteCard note={item.note} />
                ) : (
                  <Bubble
                    message={item.message}
                    contactName={`${contact.firstName ?? ""} ${contact.lastName ?? ""}`.trim() || contact.phone}
                    contactPhone={contact.phone}
                    onRetry={p.onRetry}
                  />
                )}
              </motion.div>
            );
          })}
        </div>
      </div>

      <AssignModal
        open={assignOpen}
        current={c.assignedToUserId}
        members={p.members}
        onClose={() => setAssignOpen(false)}
        onAssign={(userId) => {
          setAssignOpen(false);
          p.onAssign(userId);
        }}
      />
    </div>
  );
}

function MenuRow({ icon, label, onClick }: { icon: React.ReactNode; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[13px] hover:bg-cloud-grey"
    >
      {icon} {label}
    </button>
  );
}

function NoteCard({ note }: { note: Note }) {
  return (
    <div className="my-1.5 rounded-bubble border border-border-1 bg-border-2/50 px-3 py-2">
      <p className="text-[12px] leading-relaxed text-charcoal">
        <span className="font-medium">Internal note</span>
        <span className="text-text-muted"> · {note.authorName ?? "system"} · {relative(note.createdAt)}</span>
      </p>
      <p className="mt-0.5 text-[13px] leading-relaxed">{note.body}</p>
    </div>
  );
}

function Bubble({
  message: m,
  contactName,
  contactPhone,
  onRetry,
}: {
  message: Message;
  contactName: string;
  contactPhone: string;
  onRetry: (id: string) => void;
}) {
  const out = m.direction === "OUTBOUND";
  return (
    <div className={`flex flex-col ${out ? "items-end" : "items-start"} my-1.5`}>
      <div
        className={`max-w-[70%] rounded-bubble px-3 py-2 text-[13px] leading-relaxed ${
          out ? "border border-electric-blue bg-electric-blue text-white" : "border border-border-1 bg-panel"
        }`}
      >
        {m.body}
        {m.mediaUrls.length > 0 ? (
          <span className="mt-1 flex gap-1">
            {m.mediaUrls.map((u) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={u} src={u} alt="attachment" className="size-16 rounded-[6px] object-cover" />
            ))}
          </span>
        ) : null}
      </div>
      <span className={`mt-0.5 flex items-center gap-1.5 text-[11px] ${out ? "text-text-muted" : "text-text-muted"}`}>
        {out ? `${m.senderName ?? "Agent"} · ` : `${contactName} · ${contactPhone} · `}
        <span className="font-mono">{clock(m.createdAt)}</span>
        {out ? (
          m.status === "FAILED" ? (
            <button
              type="button"
              onClick={() => onRetry(m.id)}
              className="inline-flex items-center gap-1 text-error hover:underline"
            >
              {/* failure stays red in both themes */}
              <RotateCcw size={11} /> Failed ({m.errorCode}) · Retry
            </button>
          ) : (
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.span
                key={m.status}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.15 }}
                className="inline-flex"
              >
                <StatusText status={m.status} withDot={false} />
              </motion.span>
            </AnimatePresence>
          )
        ) : null}
      </span>
    </div>
  );
}

export function AssignModal({
  open,
  current,
  members,
  onClose,
  onAssign,
}: {
  open: boolean;
  current: string | null;
  members: Membership[];
  onClose: () => void;
  onAssign: (userId: string | null) => void;
}) {
  const [value, setValue] = useState(current ?? "");
  useEffect(() => setValue(current ?? ""), [current, open]);
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Assign conversation"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            onClick={() => {
              onAssign(value === "" ? null : value);
              onClose();
            }}
          >
            Save
          </Button>
        </>
      }
    >
      <label className="flex flex-col gap-1 text-[13px] text-text-secondary">
        Assigned to
        <Select value={value} onChange={(e) => setValue(e.target.value)}>
          <option value="">Unassigned</option>
          {members.map((m) => (
            <option key={m.user.id} value={m.user.id}>{m.user.displayName}</option>
          ))}
        </Select>
      </label>
    </Modal>
  );
}

// Small helper so the delivered tick also reads as a plain check where needed.
export function Tick() {
  return <Check size={12} />;
}
