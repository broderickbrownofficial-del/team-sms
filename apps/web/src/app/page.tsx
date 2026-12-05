"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { getApiClient } from "@/lib/api/client";
import { PAGES_MODE, logRedirect } from "@/lib/route";

/**
 * The bare root decides ONCE from the stored session and navigates exactly
 * one time — signed in → /inbox/, signed out → /login/ — then never again
 * on the same page load. No interstitial cards.
 */
export default function Home() {
  const router = useRouter();
  useEffect(() => {
    const signedIn = getApiClient().peekMe() !== null;
    const dest = signedIn ? "/inbox" : "/login";
    const bp = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
    if (PAGES_MODE) {
      logRedirect(signedIn ? "session found" : "no session", dest);
      window.location.replace(`${bp}${dest}/`);
      return;
    }
    router.replace(dest);
  }, [router]);

  return null;
}
