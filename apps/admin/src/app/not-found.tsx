"use client";

import { useEffect } from "react";
import Link from "next/link";

/** Any path outside /admin/* (e.g. "/" in a preview) lands here. */
export default function AdminNotFound() {
  useEffect(() => {
    const t = setTimeout(() => {
      window.location.href = "/admin/dashboard";
    }, 600);
    return () => clearTimeout(t);
  }, []);
  return (
    <main style={{ display: "grid", placeItems: "center", minHeight: "100vh", background: "#f1f4f8" }}>
      <div style={{ textAlign: "center" }}>
        <div style={{ width: 40, height: 40, borderRadius: 8, background: "#1687ff", margin: "0 auto 16px" }} />
        <p style={{ fontSize: 14 }}>Taking you to the admin dashboard…</p>
        <p style={{ marginTop: 8, fontSize: 13 }}>
          <Link href="/dashboard" style={{ color: "#0b6fd9" }}>Open /admin/dashboard</Link>
        </p>
      </div>
    </main>
  );
}
