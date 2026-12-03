"use client";

import { useEffect, useRef, useState } from "react";
import {
  CalendarClock,
  Paperclip,
  Smile,
  Sparkles,
  X,
} from "lucide-react";
import type { Contact, Template, User } from "@sms/shared";
import { analyzeSms } from "@sms/shared";
import { Checkbox } from "@/components/ui/checkbox";
import { IconButton } from "@/components/ui/icon-button";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/ui/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const EMOJI = ["👍", "🙏", "😊", "🎉", "👀", "✅", "❌", "📞", "📍", "🚚", "💡", "❤️", "😂", "😅", "🤝", "⏰"];
const SEGMENT_COST = 0.0079;

export interface ComposerProps {
  contact: Contact | null;
  templates: Template[];
  me: User | null;
  onSend: (input: { body: string; mediaUrls: string[]; autoArchive: boolean }) => void;
}

export function Composer({ contact, templates, me, onSend }: ComposerProps) {
  const toast = useToast();
  const [body, setBody] = useState("");
  const [media, setMedia] = useState<{ url: string; name: string }[]>([]);
  const [autoArchive, setAutoArchive] = useState(false);
  const [signature, setSignature] = useState(true);
  const [popover, setPopover] = useState<"none" | "emoji" | "templates" | "schedule" | "mms">("none");
  const [scheduleAt, setScheduleAt] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setBody("");
    setMedia([]);
    setPopover("none");
  }, [contact?.id]);

  const analysis = analyzeSms(body);
  const hasPlaceholder = /\[[^\]]+\]/.test(body);
  const canSend = body.trim().length > 0 && !hasPlaceholder && contact !== null;

  function insert(text: string) {
    setBody((b) => (b ? `${b} ${text}` : text));
  }

  function applyTemplate(t: Template) {
    const filled = t.body
      .replaceAll("{{CUSTOMER_NAME}}", contact?.firstName ?? "there")
      .replaceAll("{{first_name}}", contact?.firstName ?? "there")
      .replaceAll("{{BUSINESS_NAME}}", "Team SMS");
    setBody(filled);
    setPopover("none");
  }

  function send() {
    if (!canSend || !contact) return;
    const finalBody = signature && me?.signature ? `${body.trim()}\n${me.signature}` : body.trim();
    onSend({ body: finalBody, mediaUrls: media.map((m) => m.url), autoArchive });
    setBody("");
    setMedia([]);
    setPopover("none");
  }

  function pickFile(f: File | undefined) {
    if (!f) return;
    if (media.length >= 1) {
      toast("error", "One MMS attachment per message for now.");
      return;
    }
    setMedia([{ url: URL.createObjectURL(f), name: f.name }]);
    setPopover("none");
  }

  return (
    <div className="shrink-0 border-t border-border-1 bg-panel px-4 py-3">
      <div className="mx-auto flex max-w-[760px] flex-col gap-2">
        {media.length > 0 ? (
          <div className="flex items-center gap-2">
            {media.map((m) => (
              <span key={m.url} className="relative inline-flex">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={m.url} alt={m.name} className="size-16 rounded-[6px] border border-border-1 object-cover" />
                <button
                  type="button"
                  aria-label="Remove attachment"
                  className="absolute -top-1.5 -right-1.5 flex size-4 items-center justify-center rounded-full bg-charcoal text-white"
                  onClick={() => setMedia([])}
                >
                  <X size={10} />
                </button>
              </span>
            ))}
            <span className="text-[11px] text-text-muted">MMS attachment</span>
          </div>
        ) : null}

        <Textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
              e.preventDefault();
              send();
            }
          }}
          rows={3}
          placeholder={contact ? `Message ${contact.firstName ?? contact.phone}… (Ctrl+Enter to send)` : "Select a conversation first"}
          disabled={!contact}
        />

        {signature && me?.signature ? (
          <p className="-mt-1 text-[12px] text-text-muted italic">{me.signature}</p>
        ) : null}

        {hasPlaceholder ? (
          <p className="text-[12px] text-warning">
            Template still has an unfilled [placeholder] — fill it before sending.
          </p>
        ) : null}

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="relative">
            <IconButton label="Attach image or video (MMS)" onClick={() => setPopover(popover === "mms" ? "none" : "mms")}>
              <Paperclip size={16} />
            </IconButton>
            {popover === "mms" ? (
              <Popover title="Attachment">
                <Button variant="secondary" size="sm" onClick={() => fileRef.current?.click()}>Choose file…</Button>
                <p className="text-[11px] text-text-muted">Image or video, sent as MMS.</p>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*,video/*"
                  className="hidden"
                  onChange={(e) => pickFile(e.target.files?.[0])}
                />
              </Popover>
            ) : null}
          </div>

          <div className="relative">
            <IconButton label="Use a template" onClick={() => setPopover(popover === "templates" ? "none" : "templates")}>
              <Sparkles size={16} />
            </IconButton>
            {popover === "templates" ? (
              <Popover title="Templates" wide>
                <div className="flex flex-col gap-1">
                  {templates.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => applyTemplate(t)}
                      className="rounded-btn border border-border-1 px-2.5 py-1.5 text-left hover:bg-cloud-grey"
                    >
                      <span className="block text-[12px] font-medium">{t.title}</span>
                      <span className="block truncate text-[11px] text-text-muted">{t.body}</span>
                    </button>
                  ))}
                </div>
              </Popover>
            ) : null}
          </div>

          <div className="relative">
            <IconButton label="Schedule message" onClick={() => setPopover(popover === "schedule" ? "none" : "schedule")}>
              <CalendarClock size={16} />
            </IconButton>
            {popover === "schedule" ? (
              <Popover title="Schedule">
                <Input type="datetime-local" value={scheduleAt} onChange={(e) => setScheduleAt(e.target.value)} className="text-[12px]" />
                <Button
                  variant="primary"
                  size="sm"
                  disabled={!scheduleAt || !body.trim()}
                  onClick={() => {
                    toast("success", `Message scheduled for ${new Date(scheduleAt).toLocaleString()} (mock).`);
                    setBody("");
                    setPopover("none");
                  }}
                >
                  Schedule
                </Button>
              </Popover>
            ) : null}
          </div>

          <div className="relative">
            <IconButton label="Emoji" onClick={() => setPopover(popover === "emoji" ? "none" : "emoji")}>
              <Smile size={16} />
            </IconButton>
            {popover === "emoji" ? (
              <Popover title="Emoji">
                <div className="grid w-44 grid-cols-8 gap-0.5">
                  {EMOJI.map((e) => (
                    <button key={e} type="button" className="rounded-[4px] p-0.5 text-[15px] hover:bg-cloud-grey" onClick={() => { insert(e); setPopover("none"); }}>
                      {e}
                    </button>
                  ))}
                </div>
              </Popover>
            ) : null}
          </div>

          <span className="ml-1 font-mono text-[11px] text-text-muted">
            {analysis.segments} segment{analysis.segments === 1 ? "" : "s"} · {analysis.encoding === "GSM7" ? "GSM-7" : "Unicode"} · {analysis.length} chars · est ${(analysis.segments * SEGMENT_COST).toFixed(2)}
          </span>

          <span className="ml-auto flex items-center gap-3">
            <Checkbox label="Auto archive" checked={autoArchive} onChange={(e) => setAutoArchive(e.target.checked)} />
            <Checkbox label="Signature" checked={signature} onChange={(e) => setSignature(e.target.checked)} />
            <Button variant="primary" size="sm" disabled={!canSend} onClick={send}>
              Send
            </Button>
          </span>
        </div>
      </div>
    </div>
  );
}

function Popover({ title, children, wide = false }: { title: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <div
      className={`absolute bottom-9 left-0 z-40 flex flex-col gap-2 rounded-bubble border border-border-1 bg-panel p-3 ${
        wide ? "w-72" : "w-56"
      }`}
    >
      <p className="font-mono text-[10px] tracking-wide text-text-muted uppercase">{title}</p>
      {children}
    </div>
  );
}
