/** Any path outside the panel (e.g. "/" in a preview) forwards into the dashboard. */
export default function AdminNotFound() {
  return (
    <main style={{ display: "grid", placeItems: "center", minHeight: "100vh", background: "#f1f4f8" }}>
      <div style={{ textAlign: "center" }}>
        <div style={{ width: 40, height: 40, borderRadius: 8, background: "#1687ff", margin: "0 auto 16px" }} />
        <p style={{ fontSize: 14 }}>Taking you to the admin dashboard…</p>
        <p style={{ marginTop: 8, fontSize: 13 }}>
          <a href={`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/dashboard`} style={{ color: "#0b6fd9" }}>Open /dashboard</a>
        </p>
        <script
          dangerouslySetInnerHTML={{
            __html: `setTimeout(function(){window.location.href=${JSON.stringify((process.env.NEXT_PUBLIC_BASE_PATH ?? "") + "/dashboard")}},400)`,
          }}
        />
      </div>
    </main>
  );
}
