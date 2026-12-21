import type { NextConfig } from "next";

const API_ORIGIN = process.env.INTERNAL_API_URL ?? "http://127.0.0.1:4000";

const nextConfig: NextConfig = {
  transpilePackages: ["@ryvv/shared", "@ryvv/ui-tokens"],
  images: {
    formats: ["image/avif", "image/webp"]
  },
  poweredByHeader: false,
  async rewrites() {
    return [
      {
        source: "/api/v1/:path*",
        destination: `${API_ORIGIN}/v1/:path*`
      },
      {
        source: "/api/health",
        destination: `${API_ORIGIN}/health`
      }
    ];
  }
};

export default nextConfig;
