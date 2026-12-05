"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

const SEGMENTS = [
  "inbox",
  "archive",
  "trash",
  "contacts",
  "bulk",
  "channels",
  "calls",
  "chat",
  "auto-actions",
  "follow-ups",
  "login",
  "accept-invite",
  "settings",
  "templates",
  "dev",
];

export default function Home() {
  const router = useRouter();
  const [dest, setDest] = useState<string | null>(null);
  useEffect(() => {
    // The static-hosting 404 fallback stashes the real path here — take it ONCE.
    let stash: string | null = null;
    try {
      stash = window.sessionStorage.getItem("__ghp");
      window.sessionStorage.removeItem("__ghp");
      if (stash && stash.indexOf("404.html") !== -1) stash = null;
    } catch {
      /* storage unavailable */
    }
    const clean = stash && stash.startsWith("/") ? stash : null;
    if (clean) {
      const parts = clean.split("/").filter(Boolean);
      // Deep path into a section: hard-navigate to the prerendered segment root
      // (router.replace would RSC-fetch the dynamic path and 404 again) and let
      // the segment view consume the re-stashed path via takeStashedPath.
      const seg = parts[0];
      if (seg && SEGMENTS.includes(seg)) {
        if (parts.length > 1) {
          try {
            window.sessionStorage.setItem("__ghp", clean);
          } catch {
            /* ignore */
          }
        }
        window.location.replace(seg + "/");
        return;
      }
    }
    setDest("/inbox");
  }, []);
  useEffect(() => {
    if (dest) router.replace(dest);
  }, [dest, router]);
  return (
    <main className="flex min-h-screen items-center justify-center">
      <div className="rounded-bubble border border-border-1 bg-panel p-8 text-center">
        <div className="mx-auto mb-4 size-10 rounded-lg bg-electric-blue" />
        <p className="text-[14px]">Taking you to the inbox…</p>
        <p className="mt-2 text-[13px] text-text-secondary">
          If nothing happens, <Link href="/inbox" className="text-blue-strong hover:underline">open the inbox</Link>.
        </p>
      </div>
    </main>
  );
}
