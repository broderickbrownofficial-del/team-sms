"use client";

import { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion, AnimatePresence } from "framer-motion";
import { Check, Search } from "lucide-react";
import { useMotionPrefs } from "@sms/ui";
import type { Conversation } from "@sms/shared";
import { Input } from "@sms/ui";
import { Tabs } from "@sms/ui";
import { Avatar } from "@sms/ui";
import { relative } from "@sms/ui/time";

export type ListTab = "all" | "unread" | "mine" | "unassigned";

const TABS = [
  { id: "all", label: "All" },
  { id: "unread", label: "Unread" },
  { id: "mine", label: "Mine" },
  { id: "unassigned", label: "Unassigned" },
];

export interface ConversationListProps {
  conversations: Conversation[];
  /** contactId → display name */
  names: Map<string, string>;
  tab: ListTab;
  search: string;
  selectedId: string | null;
  onTab: (t: ListTab) => void;
  onSearch: (s: string) => void;
  onSelect: (id: string) => void;
  onLoadMore: () => void;
  hasMore: boolean;
  title: string;
}

export function ConversationList(p: ConversationListProps) {
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const { reduced } = useMotionPrefs();
  const osReduced = useReducedMotion() ?? false;
  const animate = !(reduced || osReduced);
  const prevIds = useRef<Set<string> | null>(null);
  const [freshIds, setFreshIds] = useState<Set<string>>(new Set());

  // A conversation that appears at the top after mount slides in with a
  // short electric-blue highlight that fades out.
  useEffect(() => {
    const ids = new Set(p.conversations.map((c) => c.id));
    if (prevIds.current && animate) {
      const fresh = new Set([...ids].filter((id) => !prevIds.current!.has(id)));
      if (fresh.size) {
        setFreshIds(fresh);
        const t = setTimeout(() => setFreshIds(new Set()), 1200);
        prevIds.current = ids;
        return () => clearTimeout(t);
      }
    }
    prevIds.current = ids;
  }, [p.conversations, animate]);

  useEffect(() => {
    (window as unknown as { __inboxSearch?: HTMLInputElement | null }).__inboxSearch = searchRef.current;
  }, []);

  return (
    <aside className="flex w-[250px] shrink-0 flex-col border-r border-border-1 bg-panel">
      <header className="flex flex-col gap-2 border-b border-border-1 p-3">
        <h1 className="text-[14px] font-semibold">{p.title}</h1>
        <div className="relative">
          <Search size={13} className="absolute top-2.5 left-2.5 text-text-muted" />
          <Input
            ref={searchRef}
            value={p.search}
            onChange={(e) => p.onSearch(e.target.value)}
            placeholder="Search… ( / )"
            className="h-8 pl-7 text-[13px]"
            aria-label="Search conversations"
          />
        </div>
        <Tabs tabs={TABS.map((t) => ({ ...t }))} active={p.tab} onChange={(t) => p.onTab(t as ListTab)} />
      </header>

      <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto">
        {p.conversations.length === 0 ? (
          <p className="px-3 py-6 text-center text-[12px] text-text-muted">No conversations here.</p>
        ) : (
          p.conversations.map((c, i) => (
            <Row
              key={c.id}
              conversation={c}
              name={p.names.get(c.contactId) ?? "Unknown"}
              selected={c.id === p.selectedId}
              fresh={freshIds.has(c.id)}
              index={animate && i < 15 ? i : -1}
              onSelect={() => p.onSelect(c.id)}
            />
          ))
        )}
        {p.hasMore ? (
          <button
            type="button"
            onClick={p.onLoadMore}
            className="w-full py-2.5 text-center text-[12px] text-blue-strong hover:bg-cloud-grey"
          >
            Load more
          </button>
        ) : null}
      </div>
    </aside>
  );
}

function Row({
  conversation: c,
  name,
  selected,
  fresh = false,
  index = -1,
  onSelect,
}: {
  conversation: Conversation;
  name: string;
  selected: boolean;
  fresh?: boolean;
  index?: number;
  onSelect: () => void;
}) {
  const { reduced } = useMotionPrefs();
  const osReduced = useReducedMotion() ?? false;
  const animate = !(reduced || osReduced);
  const unread = c.unreadCount > 0;
  return (
    <motion.button
      type="button"
      onClick={onSelect}
      initial={animate && index >= 0 ? { opacity: 0, y: 8 } : false}
      animate={animate ? { opacity: 1, y: 0, backgroundColor: fresh ? "rgba(22,135,255,0.14)" : "rgba(0,0,0,0)" } : { backgroundColor: "rgba(0,0,0,0)" }}
      transition={
        animate
          ? {
              duration: 0.25,
              ...(index >= 0 ? { delay: index * 0.03 } : {}),
              ...(fresh ? { backgroundColor: { duration: 1.1, ease: "easeOut" } } : {}),
            }
          : undefined
      }
      className={`flex h-10 w-full items-center gap-2.5 border-b border-border-2 px-3 text-left transition-colors ${
        selected ? "bg-selected-row" : "hover:bg-cloud-grey"
      }`}
    >
      <span className="shrink-0">
        <Avatar name={name} size="sm" />
      </span>
      <span className="min-w-0 flex-1">
        <span className={`block truncate text-[13px] leading-4 ${unread ? "font-semibold" : ""}`}>
          {name}
        </span>
        <span className="block truncate text-[11px] leading-4 text-text-muted">{c.lastMessagePreview}</span>
      </span>
      <span className="flex shrink-0 flex-col items-end gap-1">
        <span className="font-mono text-[10px] text-text-muted">{relative(c.lastMessageAt)}</span>
        {unread ? (
          // Unread: a blue dot next to the bold name — no highlight background.
          <motion.span
            key={c.unreadCount}
            initial={animate ? { scale: 0.8 } : false}
            animate={{ scale: 1 }}
            transition={{ type: "spring", stiffness: 500, damping: 26 }}
            className="size-2 rounded-full bg-electric-blue"
          />
        ) : c.lastMessageDirection === "OUTBOUND" && (c.lastMessageStatus ?? "DELIVERED") !== "FAILED" ? (
          // Delivered tick for the last outgoing message.
          <Check size={11} className="text-text-muted" aria-label="Sent" />
        ) : null}
      </span>
    </motion.button>
  );
}
