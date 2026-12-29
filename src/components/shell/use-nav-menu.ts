"use client";

import { ArrowDown, ArrowUp, EyeOff, PanelBottom, SlidersHorizontal } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import type { MenuContent } from "@/components/item-menu/menu";
import { useLinkItems } from "@/components/item-menu/use-link-items";
import { saveNavLayout } from "@/features/settings/actions";
import type { NavItem } from "./nav";
import { canAddTab, moveNavVisible, toggleNavHidden, toggleNavTab, type NavLayout } from "./nav-layout";
import { useNavLayoutState } from "./nav-layout-context";

/** The context menu of a place in the sidebar, the phone's tab bar or its "More" sheet. */
export function useNavMenu(where: "sidebar" | "phone", onLeave?: () => void) {
  const t = useTranslations("nav");
  const { layout, setLayout } = useNavLayoutState();
  const link = useLinkItems();
  const router = useRouter();

  async function save(next: NavLayout, message?: string) {
    const before = layout;
    setLayout(next);
    const res = await saveNavLayout(next).catch(() => ({ ok: false as const }));
    if (!res.ok) {
      setLayout(before);
      return void toast.error(t("menu.error"));
    }
    if (message) toast(message, { action: { label: t("menu.undo"), onClick: () => void save(before) } });
  }

  return (item: NavItem): MenuContent => {
    const name = t(item.key);
    const up = moveNavVisible(layout, item.key, -1);
    const down = moveNavVisible(layout, item.key, 1);
    const isTab = layout.tabs.includes(item.key);
    return {
      title: name,
      groups: [
        link(item.href, { onOpen: onLeave }),
        where === "sidebar"
          ? [
              { id: "up", label: t("menu.up"), icon: ArrowUp, disabled: up === layout, onSelect: () => void save(up) },
              { id: "down", label: t("menu.down"), icon: ArrowDown, disabled: down === layout, onSelect: () => void save(down) },
            ]
          : [
              {
                id: "tab",
                label: t(isTab ? "menu.removeTab" : "menu.addTab"),
                icon: PanelBottom,
                disabled: !isTab && !canAddTab(layout, item.key),
                onSelect: () => void save(toggleNavTab(layout, item.key), t(isTab ? "menu.tabRemoved" : "menu.tabAdded", { name })),
              },
            ],
        [
          { id: "hide", label: t("menu.hide"), icon: EyeOff, onSelect: () => void save(toggleNavHidden(layout, item.key), t("menu.hidden", { name })) },
          {
            id: "customize",
            label: t("menu.customize"),
            icon: SlidersHorizontal,
            onSelect: () => {
              onLeave?.();
              router.push("/settings#navigation");
            },
          },
        ],
      ],
    };
  };
}
