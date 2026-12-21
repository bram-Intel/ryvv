import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "https://ryvv.app";
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/track/"]
    },
    sitemap: `${baseUrl}/sitemap.xml`
  };
}
