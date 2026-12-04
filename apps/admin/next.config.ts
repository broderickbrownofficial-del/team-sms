import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@sms/ui", "@sms/mock", "@sms/shared"],
};

export default nextConfig;
