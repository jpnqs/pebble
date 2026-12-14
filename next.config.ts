import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const nextConfig: NextConfig = {
  cacheComponents: true,
  // Keep the dev badge away from the sidebar account menu and the mobile tab bar.
  devIndicators: { position: "top-right" },
  partialPrefetching: true,
  experimental: {
    // Dev-only instant navigation checks render each page without cookies, so every signed-in page
    // redirects to sign-in and the check can't finish. Only pages that export `instant` are checked.
    instantInsights: { validationLevel: "manual-warning" },
  },
  // Dev logs print server function arguments, which include users' API keys and notes.
  logging: { serverFunctions: false },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default withNextIntl(nextConfig);
