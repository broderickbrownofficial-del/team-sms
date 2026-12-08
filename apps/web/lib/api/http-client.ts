"use client";

import { ApiError, type ApiClient, type ImportProgress, type ImportSummary } from "@sms/mock";
import type {
  Channel,
  ChannelProviderType,
  Conversation,
  ConversationStatus,
  Contact,
  Invite,
  Membership,
  Message,
  Role,
  User,
} from "@sms/shared";
import { apiBaseUrl } from "./config";

/**
 * Real HTTP client for the wired feature areas (docs/API.md contract).
 * Areas flip one at a time — see lib/api/config.ts.
 */

function csrfHeader(): Record<string, string> {
  if (typeof document === "undefined") return {};
  const match = /(?:^|; )sms_csrf=([^;]+)/.exec(document.cookie);
  return match ? { "x-csrf-token": decodeURIComponent(match[1]) } : {};
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${apiBaseUrl()}${path}`, {
      ...init,
      credentials: "include",
      headers: {
        "content-type": "application/json",
        ...csrfHeader(),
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
  // ---------- access (auth) ----------

  async getMe(): Promise<User | null> {
    try {
      return await request<User | null>("/api/v1/me");
    } catch {
      return null; // signed out — never an error
    }
  }

  async signIn(email: string, password: string): Promise<{ codeHint?: string; sent?: boolean }> {
    return request("/api/v1/auth/sign-in", { method: "POST", body: JSON.stringify({ email, password }) });
  }

  async signInWithGoogle(email: string): Promise<{ codeHint?: string; sent?: boolean }> {
    return request("/api/v1/auth/google", { method: "POST", body: JSON.stringify({ email }) });
  }

  async verifySignInCode(email: string, code: string): Promise<void> {
    // The API sets the httpOnly session cookie on the response.
    await request("/api/v1/auth/verify", { method: "POST", body: JSON.stringify({ email, code }) });
  }

  async signOut(): Promise<void> {
    await request("/api/v1/auth/sign-out", { method: "POST" });
  }

  async getInviteByToken(token: string): Promise<{ email: string; role: string } | null> {
    return request(`/api/v1/invites/by-token/${encodeURIComponent(token)}`);
  }

  async acceptInvite(token: string, password: string): Promise<void> {
    await request("/api/v1/invites/accept", { method: "POST", body: JSON.stringify({ token, password }) });
  }

  // ---------- channels (Settings › Channels) ----------

  async listChannels(): Promise<Channel[]> {
    return request("/api/v1/channels");
  }

  async getChannel(id: string): Promise<Channel> {
    return request(`/api/v1/channels/${encodeURIComponent(id)}`);
  }

  async listAvailableNumbers(input?: { type?: string; accountSid?: string; authToken?: string; apiKey?: string }): Promise<string[]> {
    return request("/api/v1/channels/available-numbers", {
      method: "POST",
      body: JSON.stringify({ type: input?.type ?? "SMS_TWILIO", accountSid: input?.accountSid, authToken: input?.authToken, apiKey: input?.apiKey }),
    });
  }

  async connectChannel(input: { type: ChannelProviderType; label?: string; accountSid?: string; authToken?: string; apiKey?: string; publicKey?: string; number?: string; messagingServiceSid?: string }): Promise<Channel> {
    return request("/api/v1/channels", { method: "POST", body: JSON.stringify(input) });
  }

  async updateChannelDetails(id: string, patch: { label?: string; number?: string }): Promise<Channel> {
    return request(`/api/v1/channels/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(patch) });
  }

  async updateChannelAuth(id: string, patch: { accountSid?: string; authToken?: string; apiKey?: string }): Promise<Channel> {
    return request(`/api/v1/channels/${encodeURIComponent(id)}/auth`, { method: "PATCH", body: JSON.stringify(patch) });
  }

  async setCallForwarding(id: string, number: string | null): Promise<void> {
    await request(`/api/v1/channels/${encodeURIComponent(id)}/call-forwarding`, { method: "PUT", body: JSON.stringify({ number }) });
  }

  async setAlphanumericSender(id: string, sender: string | null): Promise<void> {
    await request(`/api/v1/channels/${encodeURIComponent(id)}/alphanumeric-sender`, { method: "PUT", body: JSON.stringify({ sender }) });
  }

  async deleteChannel(id: string, confirmNumber?: string): Promise<void> {
    const qs = confirmNumber ? `?confirmNumber=${encodeURIComponent(confirmNumber)}` : "";
    await request(`/api/v1/channels/${encodeURIComponent(id)}${qs}`, { method: "DELETE" });
  }

  // ---------- team (Settings › Team) ----------

  async listTeam(): Promise<Membership[]> {
    return request("/api/v1/team");
  }

  async listInvites(): Promise<Invite[]> {
    return request("/api/v1/invites");
  }

  async inviteMember(email: string, role: Role): Promise<Invite> {
    return request("/api/v1/team/invite", { method: "POST", body: JSON.stringify({ email, role }) });
  }

  async resendInvite(id: string): Promise<void> {
    await request(`/api/v1/invites/${encodeURIComponent(id)}/resend`, { method: "POST" });
  }

  async cancelInvite(id: string): Promise<void> {
    await request(`/api/v1/invites/${encodeURIComponent(id)}`, { method: "DELETE" });
  }

  async changeMemberRole(userId: string, role: Role): Promise<void> {
    await request(`/api/v1/team/${encodeURIComponent(userId)}/role`, { method: "PATCH", body: JSON.stringify({ role }) });
  }

  async setMemberDisabled(userId: string, disabled: boolean): Promise<void> {
    await request(`/api/v1/team/${encodeURIComponent(userId)}/status`, { method: "PATCH", body: JSON.stringify({ disabled }) });
  }

  async resetMemberPassword(userId: string): Promise<void> {
    await request(`/api/v1/team/${encodeURIComponent(userId)}/password-reset`, { method: "POST" });
  }

  async signOutMemberEverywhere(userId: string): Promise<void> {
    await request(`/api/v1/team/${encodeURIComponent(userId)}/sign-out-all`, { method: "POST" });
  }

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
