import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // Zalo is not in Next's bot list; without this its link previews miss the streamed title. A custom
  // value replaces the default, so this is Next's full pattern (html-bots.js) plus Zalo.
  htmlLimitedBots: /[\w-]+-Google|Google-[\w-]+|Chrome-Lighthouse|Slurp|DuckDuckBot|baiduspider|yandex|sogou|bitlybot|tumblr|vkShare|quora link preview|redditbot|ia_archiver|Bingbot|BingPreview|applebot|facebookexternalhit|facebookcatalog|Twitterbot|LinkedInBot|Slackbot|Discordbot|WhatsApp|SkypeUriPreview|Yeti|googleweblight|Googlebot|TelegramBot|Zalo/i,
  async headers() {
    return [{
      source: "/s/:code",
      headers: [
        { key: "Referrer-Policy", value: "no-referrer" },
        { key: "Cache-Control", value: "private, no-store" },
      ],
    }];
  },
  experimental: {
      turbopackFileSystemCacheForDev: true,
  }
};

export default nextConfig;
