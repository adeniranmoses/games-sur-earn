import { afterEach, describe, expect, it } from "vitest";
import { getSiteUrl } from "../site-url";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";

describe("Core SEO, Sitemap & Robots Configuration", () => {
  const origSiteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  const origNextAuthUrl = process.env.NEXTAUTH_URL;

  afterEach(() => {
    if (origSiteUrl === undefined) delete process.env.NEXT_PUBLIC_SITE_URL;
    else process.env.NEXT_PUBLIC_SITE_URL = origSiteUrl;

    if (origNextAuthUrl === undefined) delete process.env.NEXTAUTH_URL;
    else process.env.NEXTAUTH_URL = origNextAuthUrl;
  });

  it("normalizes canonical site URL without trailing slash", () => {
    process.env.NEXT_PUBLIC_SITE_URL = "https://example.vercel.app/some/path";
    expect(getSiteUrl()).toBe("https://example.vercel.app");

    delete process.env.NEXT_PUBLIC_SITE_URL;
    process.env.NEXTAUTH_URL = "invalid-url";
    expect(getSiteUrl()).toBe("https://gamessurearn.com");
  });

  it("excludes private/auth/API routes from sitemap and disallows them in robots.txt", () => {
    process.env.NEXT_PUBLIC_SITE_URL = "https://example.vercel.app";

    const map = sitemap();
    const urls = map.map((entry) => entry.url);
    expect(urls).toEqual([
      "https://example.vercel.app/",
      "https://example.vercel.app/terms",
      "https://example.vercel.app/privacy",
    ]);

    const robotsConfig = robots();
    const firstRule = Array.isArray(robotsConfig.rules)
      ? robotsConfig.rules[0]
      : robotsConfig.rules;
    expect(firstRule.disallow).toEqual(
      expect.arrayContaining([
        "/api/",
        "/admin",
        "/profile",
        "/verify-email",
        "/forgot-password",
        "/reset-password",
      ])
    );
    expect(robotsConfig.sitemap).toBe("https://example.vercel.app/sitemap.xml");
  });
});
