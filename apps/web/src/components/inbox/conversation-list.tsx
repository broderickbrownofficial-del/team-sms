"use client";

import { useEffect, useRef } from "react";
import { Check, Search } from "lucide-react";
import type { Channel, Conversation } from "@sms/shared";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Tabs } from "@/components/ui/tabs";
import { Avatar } from "@/components/ui/avatar";
import { relative } from "@/lib/time";

export type ListTab = "all" | "unread" | "mine" | "unassigned";

const TABS = [
  { id: "all", label: "All" },
  { id: "unread", label: "Unread" },
  { id: "mine", label: "Mine" },
  { id: "unassigned", label: "Unassigned" },
];

export interface ConversationListProps {
  conversations: Conversation[];
  channels: Channel[];
  /** contactId → display name */
  names: Map<string, string>;
  tab: ListTab;
  channel: string;
  search: string;
  selectedId: string | null;
  onTab: (t: ListTab) => void;
  onChannel: (c: string) => void;
  onSearch: (s: string) => void;
  onSelect: (id: string) => void;
  onLoadMore: () => void;
  hasMore: boolean;
  title: string;
}

export function ConversationList(p: ConversationListProps) {
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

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
        <Select value={p.channel} onChange={(e) => p.onChannel(e.target.value)} className="h-8 text-[13px]" aria-label="Channel filter">
          <option value="">All Channels</option>
          {p.channels.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </Select>
        <Tabs tabs={TABS.map((t) => ({ ...t }))} active={p.tab} onChange={(t) => p.onTab(t as ListTab)} />
      </header>

      <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto">
        {p.conversations.length === 0 ? (
          <p className="px-3 py-6 text-center text-[12px] text-text-muted">No conversations here.</p>
        ) : (
          p.conversations.map((c) => (
            <Row
              key={c.id}
              conversation={c}
              name={p.names.get(c.contactId) ?? "Unknown"}
              channel={p.channels.find((ch) => ch.id === c.channelId)}
              selected={c.id === p.selectedId}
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
  channel,
  selected,
  onSelect,
}: {
  conversation: Conversation;
  name: string;
  channel?: Channel;
  selected: boolean;
  onSelect: () => void;
}) {
  const unread = c.unreadCount > 0;
  return (
    <button
      type="button"
      onClick={onSelect}
      className={`flex h-10 w-full items-center gap-2.5 border-b border-border-2 px-3 text-left transition-colors ${
        selected ? "bg-selected-row" : "hover:bg-cloud-grey"
      }`}
    >
      <span className="relative shrink-0">
        <Avatar name={name} size="sm" />
        {channel ? (
          <span
            title={channel.name}
            className={`absolute -right-0.5 -bottom-0.5 size-2 rounded-full border border-panel ${
              channel.type === "TWILIO_NUMBER" ? "bg-blue-strong" : "bg-electric-blue"
            }`}
          />
        ) : null}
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
          <span className="size-2 rounded-full bg-electric-blue" />
        ) : (
          <Check size={11} className="text-text-muted" />
        )}
      </span>
    </button>
  );
}
