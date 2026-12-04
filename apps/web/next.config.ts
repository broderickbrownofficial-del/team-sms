import type { NextConfig } from "next";

const ADMIN_PORTAL = process.env.ADMIN_PORTAL_URL ?? "http://127.0.0.1:3001";

const nextConfig: NextConfig = {
  output: "standalone",
  transpilePackages: ["@sms/ui", "@sms/mock", "@sms/shared"],
  async rewrites() {
    // The admin panel is served under the team app's origin (app.<domain>/admin)
    // so both apps share the sign-in session.
    return [
      { source: "/admin", destination: `${ADMIN_PORTAL}/admin` },
      { source: "/admin/:path*", destination: `${ADMIN_PORTAL}/admin/:path*` },
    ];
  },
};

export default nextConfig;
