"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import type {
  Contact,
  Conversation,
  ConversationStatus,
  Membership,
  Message,
  Template,
} from "@sms/shared";
import { ApiError, getApiClient, takeStashedPath, siteBase as sb, type IncomingEvent } from "@/lib/api/client";
import { useMe } from "@/components/shell/me-context";
import { ConversationList, type ListTab } from "./conversation-list";
import { Thread } from "./thread";
import { Composer } from "./composer";
import { DetailsDrawer, type DetailsData } from "./details-drawer";
import { useToast } from "@sms/ui";

const PAGE = 20;

const BASE_BY_STATUS: Record<ConversationStatus, string> = {
  INBOX: "inbox",
  ARCHIVED: "archive",
  TRASH: "trash",
};

export function InboxView({ status }: { status: ConversationStatus }) {
  const router = useRouter();
  const params = useParams();
  const toast = useToast();
  const { me } = useMe();
  // The catch-all route carries the selected conversation: /inbox/<conversationId>.
  const urlId = Array.isArray(params.id) ? params.id[0] : undefined;

  const [members, setMembers] = useState<Membership[]>([]);
  const [names, setNames] = useState<Map<string, string>>(new Map());
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [thread, setThread] = useState<{
    conversation: Conversation;
    contact: Contact;
    messages: Message[];
  } | null>(null);
  const [details, setDetails] = useState<DetailsData | null>(null);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [tab, setTab] = useState<ListTab>("all");
  const [search, setSearch] = useState("");
  const [visible, setVisible] = useState(PAGE);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const selectedRef = useRef<string | null>(null);
  selectedRef.current = selectedId;
  const statusRef = useRef(status);
  statusRef.current = status;

  const loadList = useCallback(
    async (f: { tab: ListTab; search: string }) => {
      const res = await getApiClient().listConversations({
        status: statusRef.current,
        search: f.search || undefined,
      });
      let rows = res.items;
      if (f.tab === "unread") rows = rows.filter((c) => c.unreadCount > 0);
      if (f.tab === "mine") rows = rows.filter((c) => c.assignedToUserId === me?.id);
      if (f.tab === "unassigned") rows = rows.filter((c) => c.assignedToUserId === null);
      setConversations(rows);
      return rows;
    },
    [me?.id],
  );

  const loadThread = useCallback(async (id: string | null) => {
    if (!id) {
      setThread(null);
      setDetails(null);
      return;
    }
    const data = await getApiClient().getConversation(id);
    if (!data) {
      setThread(null);
      return;
    }
    setThread(data);
    getApiClient()
      .getContact(data.contact.id)
      .then((cd) => {
        if (cd) {
          setDetails({
            contact: cd.contact,
            notes: cd.notes,
            followUps: cd.followUps,
            lists: [],
          });
        }
      })
      .catch(() => {});
  }, []);

  // Initial data + fake-live subscription.
  useEffect(() => {
    getApiClient().listTeam().then(setMembers).catch(() => {});
    getApiClient()
      .listContacts()
      .then((r) => {
        setNames(new Map(r.items.map((c) => [c.id, `${c.firstName ?? ""} ${c.lastName ?? ""}`.trim() || c.phone])));
      })
      .catch(() =>
        getApiClient()
          .listContacts()
          .then((r) => {
            setNames(new Map(r.items.map((c) => [c.id, `${c.firstName ?? ""} ${c.lastName ?? ""}`.trim() || c.phone])));
          })
          .catch(() => {}),
      );
    getApiClient().listTemplates().then(setTemplates).catch(() => {});
  }, []);

  useEffect(() => {
    loadList({ tab, search })
      .then((rows) => {
        setSelectedId((cur) => {
          if (urlId) return rows.some((r) => r.id === urlId) ? urlId : null;
          if (cur && rows.some((r) => r.id === cur)) return cur;
          // Keep every page addressable: put the auto-selected conversation in the URL.
          const first = rows[0]?.id ?? null;
          if (first) router.replace(`/${BASE_BY_STATUS[status]}/${first}`, { scroll: false });
          return first;
        });
      })
      .catch(() => toast("error", "Could not load conversations (mock error)."));
    setVisible(PAGE);
  }, [loadList, tab, search, status, urlId, router, toast]);

  useEffect(() => {
    loadThread(selectedId).catch(() => {});
  }, [selectedId, loadThread]);

  // Selection follows the URL (refresh + back/forward work).
  useEffect(() => {
    setSelectedId((cur) => (urlId !== undefined ? urlId : cur));
  }, [urlId]);
  // Static-hosting deep links: the 404 stub stashes /inbox/<id> — consume it once.
  useEffect(() => {
    const seg = BASE_BY_STATUS[status];
    const stash = takeStashedPath(`/${seg}/`);
    if (stash) {
      const id = stash.split("/")[2];
      if (id) {
        setSelectedId(id);
        const siteBase = sb();
        window.history.replaceState(null, "", `${siteBase}/${seg}/${id}/`);
      }
    }
  }, [status]);

  // Fake-live: refresh + toast on incoming messages and status changes.
  const refreshRef = useRef<() => void>(() => {});
  refreshRef.current = () => {
    loadList({ tab, search }).catch(() => {});
    if (selectedRef.current) loadThread(selectedRef.current).catch(() => {});
  };
  useEffect(() => {
    const off = getApiClient().onIncoming((e: IncomingEvent) => {
      if (e.type === "incoming" && e.conversationId !== selectedRef.current) {
        toast("info", `New message from ${e.contactName ?? "a contact"}: ${e.body ?? ""}`);
      }
      refreshRef.current();
    });
    return off;
  }, [toast]);

  function run(promise: Promise<unknown>, success?: string) {
    promise
      .then(() => {
        if (success) toast("success", success);
        void loadList({ tab, search });
        if (selectedRef.current) void loadThread(selectedRef.current);
      })
      .catch((e) => toast("error", e instanceof ApiError ? e.message : "Something went wrong."));
  }

  // Keyboard shortcuts: J/K navigate, E archive, I details, C compose, / search.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable]")) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === "j" || e.key === "k") {
        e.preventDefault();
        const rows = conversations;
        if (rows.length === 0) return;
        const idx = rows.findIndex((r) => r.id === selectedRef.current);
        const next = e.key === "j" ? Math.min(rows.length - 1, idx + 1) : Math.max(0, idx - 1);
        setSelectedId(rows[next === -1 ? 0 : next].id);
      } else if (e.key === "e") {
        if (selectedRef.current) {
          const next = statusRef.current === "INBOX" ? "ARCHIVED" : "INBOX";
          run(getApiClient().updateConversationStatus(selectedRef.current, next), next === "ARCHIVED" ? "Conversation archived." : "Moved back to inbox.");
        }
      } else if (e.key === "i") {
        setDrawerOpen((v) => !v);
      } else if (e.key === "c") {
        router.push("/compose");
      } else if (e.key === "/") {
        e.preventDefault();
        (window as unknown as { __inboxSearch?: HTMLInputElement }).__inboxSearch?.focus();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversations]);

  const shown = conversations.slice(0, visible);

  return (
    <div className="-m-6 flex h-[calc(100vh-3rem)] w-[calc(100%+3rem)]">
      <ConversationList
        conversations={shown}
        names={names}
        tab={tab}
        search={search}
        selectedId={selectedId}
        onTab={setTab}
        onSearch={setSearch}
        onSelect={(id) => router.push(`/${BASE_BY_STATUS[status]}/${id}`, { scroll: false })}
        onLoadMore={() => setVisible((v) => v + PAGE)}
        hasMore={visible < conversations.length}
        title={status === "INBOX" ? "Inbox" : status === "ARCHIVED" ? "Archive" : "Trash"}
      />

      <div className="flex min-w-0 flex-1 flex-col bg-cloud-grey">
        <Thread
          data={
            thread
              ? {
                  conversation: thread.conversation,
                  contact: thread.contact,
                  messages: thread.messages,
                  notes: details?.notes ?? [],
                  nextFollowUpDue:
                    details?.followUps.filter((f) => f.status === "PENDING").sort((a, b) => (a.dueAt < b.dueAt ? -1 : 1))[0]?.dueAt ?? null,
                }
              : null
          }
          members={members}
          view={status}
          onAssign={(userId) => selectedId && run(getApiClient().assignConversation(selectedId, userId), "Assignee updated.")}
          onSetStatus={(next) => {
            if (!selectedId) return;
            run(
              getApiClient().updateConversationStatus(selectedId, next),
              next === "ARCHIVED" ? "Conversation archived." : next === "TRASH" ? "Moved to trash." : "Moved back to inbox.",
            );
            if (next !== statusRef.current) {
              setSelectedId(null);
              router.push(`/${BASE_BY_STATUS[next]}`, { scroll: false });
            }
          }}
          onOpenDetails={() => setDrawerOpen(true)}
          onToggleBlock={() => {
            if (!thread) return;
            run(getApiClient().toggleContactBlock(thread.contact.id), "Contact block setting updated.");
          }}
          onRetry={(messageId) => run(getApiClient().retryMessage(messageId), "Retrying…")}
        />

        <Composer
          contact={thread?.contact ?? null}
          templates={templates}
          me={me}
          onSend={(input) => {
            if (!selectedId) return;
            run(
              getApiClient()
                .sendMessage(selectedId, input)
                .then(() => undefined),
              input.autoArchive ? "Sent — conversation archived." : "Sent.",
            );
          }}
        />
      </div>

      <DetailsDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        data={details}
        onToggleBlock={() => {
          if (!thread) return;
          run(getApiClient().toggleContactBlock(thread.contact.id), "Contact block setting updated.");
        }}
        onAddNote={(body) => {
          if (!thread) return;
          run(getApiClient().addNote(thread.contact.id, body).then(() => undefined), "Note added.");
        }}
        onAddFollowUp={(input) => {
          if (!thread) return;
          run(getApiClient().addFollowUp(thread.contact.id, input).then(() => undefined), "Follow-up added.");
        }}
      />
    </div>
  );
}
