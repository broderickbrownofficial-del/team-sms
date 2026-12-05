"use client";

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useState, type ReactNode } from "react";
import type { Role, User } from "@sms/shared";
import { getApiClient } from "@/lib/api/client";

/** Layout effect on the client (flips cached state before first paint), effect on the server. */
const useIsoLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

interface MeState {
  me: User | null;
  /** True until the first getMe() settles. */
  loading: boolean;
  setRole: (role: Role) => Promise<void>;
  refresh: () => Promise<void>;
}

const MeContext = createContext<MeState>({
  me: null,
  loading: true,
  setRole: async () => {},
  refresh: async () => {},
});

export function MeProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  // First render matches the server (loading) — then flip to the remembered
  // session synchronously before the browser paints (no "Opening…" flash).
  useIsoLayoutEffect(() => {
    const cached = getApiClient().peekMe();
    if (cached) {
      setMe(cached);
      setLoading(false);
    }
  }, []);

  const refresh = useCallback(async () => {
    try {
      setMe(await getApiClient().getMe());
    } catch {
      setMe(null);
    } finally {
      setLoading(false);
    }
  }, []);

  const setRole = useCallback(
    async (role: Role) => {
      await getApiClient().devSetRole(role);
      await refresh();
    },
    [refresh],
  );

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return <MeContext.Provider value={{ me, loading, setRole, refresh }}>{children}</MeContext.Provider>;
}

export function useMe(): MeState {
  return useContext(MeContext);
}
