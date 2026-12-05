"use client";

import Link from "next/link";


export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <div className="max-w-md rounded-bubble border border-border-1 bg-panel p-6 text-center">
        <div className="mx-auto mb-3 size-8 rounded-lg bg-error/20" />
        <h1 className="text-[15px] font-semibold">Something broke on this screen</h1>
        <p className="mt-1 font-mono text-[12px] text-text-secondary">{error.message || "Unknown error"}</p>
        <p className="mt-3 text-[13px] text-text-secondary">
          <Link href="/inbox" className="text-blue-strong hover:underline">Back to the inbox</Link>
        </p>
      </div>
    </main>
  );
}
