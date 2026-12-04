import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  basePath: "/admin",
  transpilePackages: ["@sms/ui", "@sms/mock", "@sms/shared"],
};

export default nextConfig;
