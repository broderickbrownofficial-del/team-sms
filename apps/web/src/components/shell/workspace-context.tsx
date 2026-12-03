"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import type { Workspace } from "@sms/shared";
import { getApiClient } from "@/lib/api/client";

interface WorkspaceState {
  workspaces: Array<Workspace & { unreadCount: number; current?: boolean }>;
  workspaceId: string | null;
  workspace: Workspace | null;
  loading: boolean;
  switchTo: (id: string) => Promise<void>;
}

const WorkspaceContext = createContext<WorkspaceState>({
  workspaces: [],
  workspaceId: null,
  workspace: null,
  loading: true,
  switchTo: async () => {},
});

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [workspaces, setWorkspaces] = useState<WorkspaceState["workspaces"]>([]);
  const [workspaceId, setWorkspaceId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const list = await getApiClient().listWorkspaces();
      setWorkspaces(list);
      setWorkspaceId(list.find((w) => w.current)?.id ?? list[0]?.id ?? null);
    } catch {
      setWorkspaces([]);
      setWorkspaceId(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const switchTo = useCallback(async (id: string) => {
    await getApiClient().setWorkspace(id);
    // The keyed remount downstream reloads everything for this workspace.
    const list = await getApiClient().listWorkspaces().catch(() => []);
    setWorkspaces(list);
    setWorkspaceId(list.find((w) => w.current)?.id ?? id);
  }, []);

  return (
    <WorkspaceContext.Provider
      value={{ workspaces, workspaceId, workspace: workspaces.find((w) => w.id === workspaceId) ?? null, loading, switchTo }}
    >
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace(): WorkspaceState {
  return useContext(WorkspaceContext);
}
