import type { NextConfig } from "next";

// Pages-mode config, swapped in by scripts/build-pages.sh (see PREVIEW.md).
const REPO = process.env.REPO_NAME ?? "team-sms";

const nextConfig: NextConfig = {
  output: "export",
  distDir: ".next-pages",
  basePath: `/${REPO}`,
  assetPrefix: `/${REPO}`,
  trailingSlash: true,
  images: { unoptimized: true },
  transpilePackages: ["@sms/ui", "@sms/mock", "@sms/shared"],
  env: { NEXT_PUBLIC_PREVIEW_PAGES: "1", NEXT_PUBLIC_BASE_PATH: `/${REPO}` },
};

export default nextConfig;
