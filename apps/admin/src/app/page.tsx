"use client";

import { useEffect } from "react";
import { getApiClient } from "@sms/mock";

/**
 * Decide ONCE from the stored session, then navigate exactly one time:
 * signed in → dashboard, signed out → the team app's sign-in.
 */
export default function AdminIndex() {
  useEffect(() => {
    const signedIn = getApiClient().peekMe() !== null;
    const base = (process.env.NEXT_PUBLIC_BASE_PATH ?? "").replace(/\/$/, "");
    if (signedIn) {
      console.debug("[pages] /admin: session found → /admin/dashboard/");
      window.location.replace(`${base}/dashboard/`);
      return;
    }
    console.debug("[pages] /admin: no session → team sign-in");
    const teamBase = base.replace(/\/admin$/, "") || "/team-sms";
    window.location.replace(`${teamBase}/login/?next=${encodeURIComponent("/admin/dashboard")}`);
  }, []);
  return null;
}
