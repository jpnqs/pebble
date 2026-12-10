import type { MetadataRoute } from "next";
import common from "../../messages/en/common.json";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: common.appName,
    short_name: common.appName,
    description: common.tagline,
    id: "/",
    start_url: "/today",
    scope: "/",
    display: "standalone",
    background_color: "#faf8f5",
    theme_color: "#367858",
    categories: ["productivity"],
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
