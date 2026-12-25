import type { MetadataRoute } from "next";

// Đọc PUBLIC_WEB_URL lúc chạy, không đóng cứng lúc build.
export const dynamic = "force-dynamic";

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = (process.env.PUBLIC_WEB_URL || "http://localhost:3000").replace(/\/+$/, "");
  return ["/", "/converter", "/sheet", "/community", "/performance"].map((path) => ({
    url: `${baseUrl}${path}`,
  }));
}
