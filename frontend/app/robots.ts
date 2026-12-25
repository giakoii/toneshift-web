import type { MetadataRoute } from "next";

// Đọc PUBLIC_WEB_URL lúc chạy, không đóng cứng lúc build.
export const dynamic = "force-dynamic";

export default function robots(): MetadataRoute.Robots {
  const baseUrl = (process.env.PUBLIC_WEB_URL || "http://localhost:3000").replace(/\/+$/, "");
  return {
    // Trang riêng tư dựa vào noindex. Không chặn /s/ để bot xem trước liên kết còn đọc được.
    rules: { userAgent: "*", allow: "/", disallow: "/api/" },
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
