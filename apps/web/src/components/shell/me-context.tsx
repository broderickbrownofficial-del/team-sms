"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import type { Role, User } from "@sms/shared";
import { getApiClient } from "@/lib/api/client";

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
