"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

export default function Home() {
  const router = useRouter();
  useEffect(() => {
    router.replace("/inbox");
  }, [router]);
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
