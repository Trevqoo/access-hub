import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    unoptimized: true,
  },
  cacheComponents: false,
  devIndicators: false,
  poweredByHeader: false,
  turbopack: {
    root: import.meta.dirname,
  },
};

export default nextConfig;
