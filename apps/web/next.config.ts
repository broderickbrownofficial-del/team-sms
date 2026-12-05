import type { NextConfig } from "next";

const PAGES = process.env.PREVIEW_PAGES === "1";
const REPO = process.env.REPO_NAME ?? "team-sms";
const ADMIN_PORTAL = process.env.ADMIN_PORTAL_URL ?? "http://127.0.0.1:3001";

const nextConfig: NextConfig = PAGES
  ? {
      // GitHub Pages preview: fully static, mock client only.
      output: "export",
      basePath: `/${REPO}`,
      assetPrefix: `/${REPO}`,
      trailingSlash: true,
      images: { unoptimized: true },
      transpilePackages: ["@sms/ui", "@sms/mock", "@sms/shared"],
      env: { NEXT_PUBLIC_PREVIEW_PAGES: "1", NEXT_PUBLIC_BASE_PATH: `/${REPO}` },
    }
  : {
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
