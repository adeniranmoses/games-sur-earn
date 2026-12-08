import type { MetadataRoute } from "next";
import { getSiteUrl } from "@/lib/site-url";

export default function robots(): MetadataRoute.Robots {
  const baseUrl = getSiteUrl();

  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/terms", "/privacy"],
        disallow: [
          "/api/",
          "/admin",
          "/admin/",
          "/profile",
          "/earn",
          "/ads",
          "/quests",
          "/withdraw",
          "/verify-email",
          "/forgot-password",
          "/reset-password",
          "/r/",
        ],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
