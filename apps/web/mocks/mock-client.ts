import { sleep, mulberry32 } from "./util";
import { seed } from "./seed";
import { ApiError, type ApiClient, type ListContactsParams, type ListConversationsParams } from "../lib/api/types";

/** Chance a read call "fails" so loading and error states get exercised. */
export let FAKE_ERROR_RATE = 0.04;

export function setFakeErrorRate(rate: number): void {
  FAKE_ERROR_RATE = rate;
}

async function simulate<T>(result: T): Promise<T> {
  await sleep(120 + Math.random() * 260);
  if (Math.random() < FAKE_ERROR_RATE) {
    throw new ApiError(503, "Simulated network error from the mock client");
  }
  return structuredClone(result);
}

function matchSearch(haystack: string | null, needle: string): boolean {
  return (haystack ?? "").toLowerCase().includes(needle.toLowerCase());
}

export class MockApiClient implements ApiClient {
  private rng = mulberry32(2026);

  async getMe() {
    return simulate(seed.users[0] ?? null);
  }

  async listConversations(params: ListConversationsParams = {}) {
    let rows = seed.conversations.filter((c) =>
      params.status ? c.status === params.status : c.status === "INBOX",
    );
    if (params.channelId) rows = rows.filter((c) => c.channelId === params.channelId);
    if (params.assignedToUserId) rows = rows.filter((c) => c.assignedToUserId === params.assignedToUserId);
    if (params.search) {
      const byId = new Map(seed.contacts.map((c) => [c.id, c]));
      rows = rows.filter((c) => {
        const contact = byId.get(c.contactId);
        return (
          matchSearch(contact ? `${contact.firstName} ${contact.lastName}` : null, params.search!) ||
          matchSearch(c.lastMessagePreview, params.search!)
        );
      });
    }
    rows = [...rows].sort((a, b) => ((a.lastMessageAt ?? "") < (b.lastMessageAt ?? "") ? 1 : -1));
    return simulate({ items: rows, total: rows.length });
  }

  async getConversation(id: string) {
    const conversation = seed.conversations.find((c) => c.id === id);
    if (!conversation) return simulate(null);
    const contact = seed.contacts.find((c) => c.id === conversation.contactId)!;
    const messages = seed.messages
      .filter((m) => m.conversationId === id)
      .sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
    return simulate({ conversation, contact, messages });
  }

  async listContacts(params: ListContactsParams = {}) {
    let rows = seed.contacts;
    if (params.listId) rows = rows.filter((c) => c.listIds.includes(params.listId!));
    if (params.search) {
      rows = rows.filter(
        (c) =>
          matchSearch(`${c.firstName ?? ""} ${c.lastName ?? ""}`, params.search!) ||
          matchSearch(c.phone, params.search!),
      );
    }
    return simulate({ items: rows, total: rows.length });
  }

  async getContact(id: string) {
    const contact = seed.contacts.find((c) => c.id === id);
    if (!contact) return simulate(null);
    return simulate({
      contact,
      notes: seed.notes.filter((n) => n.contactId === id),
      followUps: seed.followUps.filter((f) => f.contactId === id),
    });
  }

  async listChannels() {
    return simulate(seed.channels);
  }

  async listTemplates() {
    return simulate(seed.templates);
  }

  async listBulkJobs() {
    return simulate([...seed.bulkJobs].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)));
  }

  async getBulkJob(id: string) {
    const job = seed.bulkJobs.find((j) => j.id === id);
    if (!job) return simulate(null);
    return simulate({ job, recipients: seed.bulkRecipients.filter((r) => r.jobId === id) });
  }

  async listTeam() {
    return simulate(
      seed.users.map((u, i) => ({
        id: `mem-${i + 1}`,
        user: { id: u.id, email: u.email, displayName: u.displayName, photoUrl: u.photoUrl },
        role: u.role,
        status: u.status === "ACTIVE" ? ("ACTIVE" as const) : ("DISABLED" as const),
        lastSignInAt: u.lastSignInAt,
      })),
    );
  }

  async listAutoActions() {
    return simulate(seed.autoActions);
  }

  async listInternalChat() {
    return simulate([...seed.internalChat].sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1)));
  }

  async getAdminStats(rangeDays: number) {
    return simulate(seed.adminStats(rangeDays || 30));
  }
}
