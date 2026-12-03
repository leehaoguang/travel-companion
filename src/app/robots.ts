import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/share/public";

/** Search engines may index public pages; private areas (your trips, style, APIs, test pages) are off limits. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/api/", "/trips", "/style", "/join/", "/auth/", "/preview/", "/login"],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
