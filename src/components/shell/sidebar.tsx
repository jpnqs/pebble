"use client";

import { motion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { Plus, Search, SlidersHorizontal } from "lucide-react";
import { Brand } from "@/components/brand";
import { Shortcut } from "@/components/shortcut";
import { cn } from "@/lib/utils";
import { isActive, navItem, type NavItem } from "./nav";
import { sidebarGroups } from "./nav-layout";
import { useNavLayout } from "./nav-layout-context";
import { useQuickAdd } from "./quick-add";
import { useShell } from "./shell-context";
import { SHORTCUTS } from "./shortcuts";
import { UserMenu } from "./user-menu";
import { useBuddyHidden, useBuddySpot } from "@/features/buddy/store";

export function Sidebar() {
  const t = useTranslations();
  const { setPaletteOpen } = useShell();
  const quickAdd = useQuickAdd();
  const buddyHidden = useBuddyHidden();
  // Room for the buddy in its corner; none once it has been dragged elsewhere.
  const buddySpot = useBuddySpot();
  const buddyInCorner = !buddyHidden && !buddySpot;
  const groups = sidebarGroups(useNavLayout());

  return (
    <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col gap-4 border-r border-sidebar-border bg-sidebar px-3 py-4 text-sidebar-foreground md:flex focus-mode:hidden">
      <div className="px-2">
        <Brand />
      </div>

      <div className="space-y-1">
        <button
          type="button"
          onClick={() => setPaletteOpen(true)}
          className="flex h-9 w-full items-center gap-2 rounded-lg border border-sidebar-border bg-background/60 px-2.5 text-sm text-muted-foreground transition-colors hover:bg-background hover:text-foreground"
        >
          <Search className="size-4" />
          <span className="flex-1 text-left">{t("shell.searchShort")}</span>
          <Shortcut keys={SHORTCUTS.palette} />
        </button>
        <button
          type="button"
          onClick={quickAdd}
          className="flex h-9 w-full items-center gap-2 rounded-lg px-2.5 text-sm font-medium text-primary transition-colors hover:bg-sidebar-accent"
        >
          <Plus className="size-4" />
          <span className="flex-1 text-left">{t("shell.quickAdd")}</span>
          <Shortcut keys={SHORTCUTS.quickAdd} />
        </button>
      </div>

      <nav className="group/nav flex-1 space-y-5 overflow-y-auto">
        {groups.map((keys, i) => (
          <NavGroup key={i} items={keys.map(navItem)} />
        ))}
        <Link
          href="/settings#navigation"
          className={cn(
            "flex h-8 items-center gap-2.5 rounded-lg px-2.5 text-xs text-muted-foreground transition-opacity hover:text-foreground",
            // Shown on hover; always when every place is hidden, so the way back is visible.
            groups.length > 0 && "opacity-0 group-hover/nav:opacity-100 focus-visible:opacity-100",
          )}
        >
          <SlidersHorizontal className="size-3.5" />
          {t("nav.customize")}
        </Link>
      </nav>

      {/* Room for the buddy (features/buddy), which floats here. */}
      {buddyInCorner && <div aria-hidden className="h-28 shrink-0" />}
      <UserMenu />
    </aside>
  );
}

function NavGroup({ items }: { items: NavItem[] }) {
  const t = useTranslations("nav");
  const pathname = usePathname();
  return (
    <ul className="space-y-0.5">
      {items.map((item) => {
        const active = isActive(pathname, item.href);
        const Icon = item.icon;
        return (
          <li key={item.key}>
            <Link
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "relative flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-sm transition-colors",
                active ? "font-medium text-sidebar-accent-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {active && (
                <motion.span
                  layoutId="sidebar-active"
                  className="absolute inset-0 rounded-lg bg-sidebar-accent"
                  transition={{ type: "spring", stiffness: 500, damping: 40 }}
                />
              )}
              <Icon className={cn("relative size-4", active && "text-primary")} />
              <span className="relative">{t(item.key)}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
