"use client";

/** The real API client for the admin panel (docs/API.md › Admin app). */

export interface AdminSession {
  id: string;
  email: string;
  displayName: string;
  photoUrl: string | null;
  role: string;
  status: string;
  workspaceId: string | null;
  signature: string | null;
}

function apiBase(): string {
  return process.env.NEXT_PUBLIC_API_URL ?? "";
}

function csrfHeader(): Record<string, string> {
  if (typeof document === "undefined") return {};
  const match = /(?:^;|; )sms_csrf=([^;]+)/.exec(document.cookie) ?? /(?:^|; )sms_csrf=([^;]+)/.exec(document.cookie);
  return match ? { "x-csrf-token": decodeURIComponent(match[1]) } : {};
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${apiBase()}${path}`, {
    ...init,
    credentials: "include",
    headers: { "content-type": "application/json", ...csrfHeader(), ...(init?.headers ?? {}) },
  });
  if (res.status === 204) return undefined as T;
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const message = (json as { message?: string | string[] } | null)?.message;
    const err = new Error(Array.isArray(message) ? message[0] : (message ?? `Request failed (${res.status}).`));
    (err as Error & { status?: number }).status = res.status;
    throw err;
  }
  return json as T;
}

export class HttpAdminClient {
  async getMe(): Promise<AdminSession | null> {
    try {
      return await request<AdminSession | null>("/api/v1/me");
    } catch {
      return null;
    }
  }

  async getAdminOverview(days: number, workspace: string | "all") {
    return request(`/api/v1/admin/overview?days=${days}&workspace=${encodeURIComponent(workspace)}`);
  }

  async listAdminMemberships() {
    return request("/api/v1/admin/memberships");
  }

  async inviteAdminUser(email: string, role: string, workspaceId: string): Promise<void> {
    await request("/api/v1/admin/invite", { method: "POST", body: JSON.stringify({ email, role, workspaceId }) });
  }

  async setAdminUserDisabled(userId: string, disabled: boolean): Promise<void> {
    await request(`/api/v1/admin/users/${encodeURIComponent(userId)}/status`, { method: "PATCH", body: JSON.stringify({ disabled }) });
  }

  async resetAdminPassword(userId: string): Promise<void> {
    await request(`/api/v1/admin/users/${encodeURIComponent(userId)}/password-reset`, { method: "POST" });
  }

  async signOutAdminEverywhere(userId: string): Promise<void> {
    await request(`/api/v1/admin/users/${encodeURIComponent(userId)}/sign-out-all`, { method: "POST" });
  }

  async createWorkspaceAdmin(name: string, provider: string, number: string) {
    return request("/api/v1/admin/workspaces", { method: "POST", body: JSON.stringify({ name, provider, number }) });
  }

  async setWorkspaceBulkServiceAdmin(workspaceId: string, sid: string | null): Promise<void> {
    await request(`/api/v1/admin/workspaces/${encodeURIComponent(workspaceId)}/bulk-service`, { method: "PUT", body: JSON.stringify({ sid }) });
  }

  async addMemberToWorkspace(workspaceId: string, email: string, role: string): Promise<void> {
    await request(`/api/v1/admin/workspaces/${encodeURIComponent(workspaceId)}/members`, { method: "POST", body: JSON.stringify({ email, role }) });
  }

  async removeMemberFromWorkspace(workspaceId: string, userId: string): Promise<void> {
    await request(`/api/v1/admin/workspaces/${encodeURIComponent(workspaceId)}/members/${encodeURIComponent(userId)}`, { method: "DELETE" });
  }

  async listOptOuts(): Promise<Array<{ workspaceId: string; workspaceName: string; count: number }>> {
    return request("/api/v1/admin/opt-outs");
  }

  async listGlobalBlocks(): Promise<string[]> {
    return request("/api/v1/admin/global-blocks");
  }

  async addGlobalBlock(phone: string): Promise<void> {
    await request("/api/v1/admin/global-blocks", { method: "POST", body: JSON.stringify({ phone }) });
  }

  async removeGlobalBlock(phone: string): Promise<void> {
    await request(`/api/v1/admin/global-blocks/${encodeURIComponent(phone)}`, { method: "DELETE" });
  }

  async listAuditLogAdmin(workspace: string | "all", person: string | null, action: string | null) {
    const qs = new URLSearchParams({ workspace });
    if (person) qs.set("person", person);
    if (action) qs.set("action", action);
    return request(`/api/v1/admin/audit?${qs.toString()}`);
  }
}
