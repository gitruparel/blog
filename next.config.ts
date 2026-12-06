import type { NextConfig } from "next";
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";

if (process.argv.includes("dev")) {
  initOpenNextCloudflareForDev();
}

const nextConfig: NextConfig = {
  basePath: "/blog",
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
