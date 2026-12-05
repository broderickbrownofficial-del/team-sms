"use client";

import { ApiError, type ApiClient } from "@sms/mock";
import type { Conversation, ConversationStatus, Contact, Message } from "@sms/shared";
import { apiBaseUrl } from "./config";

/**
 * Real HTTP client for the wired feature areas (docs/API.md contract).
 * Areas flip one at a time — see lib/api/config.ts.
 */

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${apiBaseUrl()}${path}`, {
      ...init,
      credentials: "include",
      headers: {
        "content-type": "application/json",
        ...(init?.headers ?? {}),
      },
    });
  } catch {
    throw new ApiError(503, "Cannot reach the API.");
  }
  if (res.status === 204) return undefined as T;
  const body = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) {
    const message = (body as { message?: string | string[] } | null)?.message;
    throw new ApiError(res.status, Array.isArray(message) ? message[0] : (message ?? `Request failed (${res.status}).`));
  }
  return body as T;
}

export class HttpApiClient {
  // ---------- conversations (the first area on the real API) ----------

  async listConversations(params: { status?: ConversationStatus; assignedToUserId?: string; search?: string } = {}): Promise<{ items: Conversation[]; total: number }> {
    const qs = new URLSearchParams();
    if (params.status) qs.set("status", params.status);
    if (params.assignedToUserId) qs.set("assignedTo", params.assignedToUserId);
    if (params.search) qs.set("search", params.search);
    return request(`/api/v1/conversations?${qs.toString()}`);
  }

  async getConversation(id: string): Promise<{ conversation: Conversation; contact: Contact; messages: Message[] } | null> {
    try {
      return await request(`/api/v1/conversations/${encodeURIComponent(id)}`);
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return null;
      throw e;
    }
  }

  async markConversationRead(id: string): Promise<void> {
    await request(`/api/v1/conversations/${encodeURIComponent(id)}/read`, { method: "POST" });
  }

  async sendMessage(conversationId: string, input: { body: string; mediaUrls?: string[]; autoArchive?: boolean }): Promise<Message> {
    return request(`/api/v1/conversations/${encodeURIComponent(conversationId)}/messages`, {
      method: "POST",
      body: JSON.stringify(input),
    });
  }

  async updateConversationStatus(id: string, status: ConversationStatus): Promise<void> {
    await request(`/api/v1/conversations/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ status }) });
  }

  async assignConversation(id: string, userId: string | null): Promise<void> {
    await request(`/api/v1/conversations/${encodeURIComponent(id)}/assign`, { method: "PUT", body: JSON.stringify({ userId }) });
  }
}
