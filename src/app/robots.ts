import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const baseUrl = process.env.NEXTAUTH_URL || "https://gamessurearn.com";

  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/quests", "/earn", "/ads", "/withdraw", "/terms", "/privacy", "/login", "/register"],
        disallow: [
          "/admin",
          "/admin/*",
          "/api/admin/*",
          "/api/cron/*",
          "/api/webhooks/*",
          "/profile",
        ],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
