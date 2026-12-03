"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { BellOff, BellRing, Paperclip, Send, Smile } from "lucide-react";
import type { InternalChatMessage } from "@sms/shared";
import { ApiError, getApiClient } from "@/lib/api/client";
import { relative } from "@/lib/time";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/ui/toast";

const EMOJI = ["👍", "🙏", "😂", "🎉", "👀", "✅", "❤️", "⏰"];
const MUTE_KEY = "internal-chat-muted";

export function InternalChatView() {
  const toast = useToast();
  const [messages, setMessages] = useState<InternalChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [media, setMedia] = useState<{ url: string; name: string } | null>(null);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [muted, setMuted] = useState(false);
  const [sending, setSending] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const mutedRef = useRef(false);
  mutedRef.current = muted;

  useEffect(() => {
    setMuted(window.localStorage.getItem(MUTE_KEY) === "1");
  }, []);

  const load = useCallback(() => {
    getApiClient()
      .listInternalChat()
      .then(setMessages)
      .catch(() => {});
  }, []);

  useEffect(() => {
    load();
    const off = getApiClient().onIncoming((e) => {
      if (e.type !== "chat") return;
      load();
      if (!mutedRef.current) toast("info", "New message in internal chat.");
    });
    return off;
  }, [load, toast]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [messages.length]);

  async function send() {
    if (!draft.trim() && !media) return;
    setSending(true);
    try {
      await getApiClient().sendInternalChat({ body: draft.trim(), mediaUrls: media ? [media.url] : [] });
      setDraft("");
      setMedia(null);
      load();
    } catch (e) {
      toast("error", e instanceof ApiError ? e.message : "Could not send.");
    } finally {
      setSending(false);
    }
  }

  function toggleMute() {
    const next = !muted;
    setMuted(next);
    window.localStorage.setItem(MUTE_KEY, next ? "1" : "0");
    toast("info", next ? "Internal chat notifications muted." : "Internal chat notifications on.");
  }

  function renderBody(body: string) {
    // @mentions render in blue
    return body.split(/(@[A-Za-z]+)/g).map((part, i) =>
      part.startsWith("@") ? (
        <span key={i} className="font-medium text-blue-strong">{part}</span>
      ) : (
        part
      ),
    );
  }

  return (
    <section className="flex h-[calc(100vh-8rem)] flex-col rounded-bubble border border-border-1 bg-panel">
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-border-1 px-4">
        <h1 className="text-[15px] font-semibold">Internal chat</h1>
        <span className="flex items-center gap-2 text-[12px] text-text-muted">
          {muted ? "muted" : "notifications on"}
          <IconButton label={muted ? "Unmute notifications" : "Mute notifications"} onClick={toggleMute}>
            {muted ? <BellOff size={15} /> : <BellRing size={15} />}
          </IconButton>
        </span>
      </header>

      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto p-4">
        <div className="flex flex-col gap-3">
          {messages.map((m) => (
            <div key={m.id} className="flex items-start gap-2.5">
              <Avatar name={m.authorName ?? "?"} size="sm" />
              <div className="min-w-0">
                <p className="text-[12px] text-text-muted">
                  <span className="font-medium text-charcoal">{m.authorName ?? "system"}</span> ·{" "}
                  <span className="font-mono text-[11px]">{relative(m.createdAt)}</span>
                </p>
                <p className="text-[13px] leading-relaxed">
                  {renderBody(m.body)}
                  {m.mediaUrls?.length ? (
                    <span className="mt-1 flex gap-1">
                      {m.mediaUrls.map((u) => (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img key={u} src={u} alt="attachment" className="size-20 rounded-[6px] border border-border-1 object-cover" />
                      ))}
                    </span>
                  ) : null}
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="shrink-0 border-t border-border-1 p-3">
        {media ? (
          <div className="mb-2 flex items-center gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={media.url} alt={media.name} className="size-12 rounded-[6px] border border-border-1 object-cover" />
            <Button variant="ghost" size="sm" onClick={() => setMedia(null)}>Remove</Button>
          </div>
        ) : null}
        <div className="flex items-end gap-2">
          <div className="min-w-0 flex-1">
            <Textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === "Enter") void send();
              }}
              rows={2}
              placeholder="Message the team… use @name to mention (Ctrl+Enter)"
            />
            <div className="mt-1.5 flex items-center gap-1.5">
              <div className="relative">
                <IconButton label="Emoji" onClick={() => setEmojiOpen((v) => !v)}>
                  <Smile size={15} />
                </IconButton>
                {emojiOpen ? (
                  <div className="absolute bottom-8 left-0 z-30 grid w-40 grid-cols-4 gap-0.5 rounded-bubble border border-border-1 bg-panel p-2">
                    {EMOJI.map((e) => (
                      <button key={e} type="button" className="rounded-[4px] p-0.5 text-[15px] hover:bg-cloud-grey" onClick={() => { setDraft((d) => `${d}${e}`); setEmojiOpen(false); }}>
                        {e}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
              <label className="inline-flex">
                <IconButton label="Attach a file" onClick={(e) => (e.currentTarget.parentElement?.querySelector("input") as HTMLInputElement)?.click()}>
                  <Paperclip size={15} />
                </IconButton>
                <input
                  type="file"
                  accept="image/*,video/*,.pdf"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) setMedia({ url: URL.createObjectURL(f), name: f.name });
                  }}
                />
              </label>
              <span className="text-[11px] text-text-muted">Text, emoji, images, files and video. Separate from customer messages.</span>
            </div>
          </div>
          <Button variant="primary" disabled={sending || (!draft.trim() && !media)} onClick={send}>
            <Send size={13} /> Send
          </Button>
        </div>
      </div>
    </section>
  );
}
