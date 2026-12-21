import type { NextConfig } from "next";

const API_ORIGIN = process.env.INTERNAL_API_URL;

const nextConfig: NextConfig = {
  transpilePackages: ["@ryvv/shared", "@ryvv/ui-tokens"],
  images: {
    formats: ["image/avif", "image/webp"]
  },
  poweredByHeader: false,
  compress: true,
  async rewrites() {
    if (!API_ORIGIN && process.env.NODE_ENV === "production") {
      return [];
    }
    return [
      {
        source: "/api/v1/:path*",
        destination: `${API_ORIGIN ?? "http://127.0.0.1:4000"}/v1/:path*`
      }
    ];
  }
};

export default nextConfig;
