"use client";

import { ArrowUpRight, SquareArrowOutUpRight } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import type { MenuItem } from "./menu";

/** "Open" and "Open in new tab" for items that are links (our menu replaces the browser's link menu). */
export function useLinkItems() {
  const t = useTranslations("common.menu");
  const router = useRouter();
  return (href: string, opts: { shortcut?: string; scroll?: boolean; onOpen?: () => void } = {}): MenuItem[] => [
    {
      id: "open",
      label: t("open"),
      icon: ArrowUpRight,
      shortcut: opts.shortcut,
      onSelect: () => {
        opts.onOpen?.();
        router.push(href, { scroll: opts.scroll ?? true });
      },
    },
    { id: "new-tab", label: t("newTab"), icon: SquareArrowOutUpRight, onSelect: () => void window.open(href, "_blank", "noopener") },
  ];
}
