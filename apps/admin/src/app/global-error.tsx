"use client";

import Link from "next/link";

export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  return (
    <main style={{ display: "grid", placeItems: "center", minHeight: "100vh", background: "#f1f4f8" }}>
      <div style={{ maxWidth: 420, textAlign: "center", background: "#fff", border: "1px solid #e1e6ed", borderRadius: 12, padding: 24 }}>
        <div style={{ width: 32, height: 32, borderRadius: 8, background: "rgba(201,48,44,0.2)", margin: "0 auto 12px" }} />
        <h1 style={{ fontSize: 15, fontWeight: 600 }}>Something broke on this screen</h1>
        <p style={{ marginTop: 4, fontSize: 12, color: "#5d6878", fontFamily: "monospace" }}>{error.message || "Unknown error"}</p>
        <p style={{ marginTop: 12, fontSize: 13 }}>
          <Link href="/dashboard" style={{ color: "#0b6fd9" }}>Back to the dashboard</Link>
        </p>
      </div>
    </main>
  );
}
