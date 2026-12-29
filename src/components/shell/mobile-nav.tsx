"use client";

import { Ellipsis, Plus, Search, SlidersHorizontal } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Brand } from "@/components/brand";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { isActive, navItem, type NavItem } from "./nav";
import { NavCountBadge, useNavCount } from "./nav-counts";
import { moreKeys } from "./nav-layout";
import { useNavLayout } from "./nav-layout-context";
import { useQuickAdd } from "./quick-add";
import { useShell } from "./shell-context";
import { NavEntry } from "./sidebar";
import { useNavMenu } from "./use-nav-menu";
import { UserMenu } from "./user-menu";

/** Mobile top bar: brand, search and account. */
export function MobileTopBar() {
  const t = useTranslations("shell");
  const { setPaletteOpen } = useShell();
  return (
    <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-border/60 bg-background/85 px-4 backdrop-blur md:hidden focus-mode:hidden">
      <Brand />
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => setPaletteOpen(true)}
          aria-label={t("search")}
          className="grid size-9 place-items-center rounded-lg text-muted-foreground hover:bg-muted"
        >
          <Search className="size-5" />
        </button>
        <UserMenu compact />
      </div>
    </header>
  );
}

function TabCount({ navKey, inline }: { navKey: NavItem["key"]; inline?: boolean }) {
  return <NavCountBadge value={useNavCount(navKey)} floating={!inline} />;
}

/** Mobile bottom tab bar plus floating quick-add button. */
export function MobileTabBar() {
  const t = useTranslations();
  const pathname = usePathname();
  const quickAdd = useQuickAdd();
  const [moreOpen, setMoreOpen] = useState(false);
  const layout = useNavLayout();
  const navMenu = useNavMenu("phone", () => setMoreOpen(false));
  const tabs = layout.tabs.map(navItem);
  const more = moreKeys(layout).map(navItem);
  const moreActive = more.some((n) => isActive(pathname, n.href));

  return (
    <>
      <button
        type="button"
        onClick={quickAdd}
        aria-label={t("shell.quickAdd")}
        className="fixed right-4 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-30 grid size-14 place-items-center rounded-2xl bg-primary text-primary-foreground shadow-lg shadow-primary/25 transition-transform active:scale-95 md:hidden focus-mode:hidden"
      >
        <Plus className="size-6" />
      </button>

      <nav data-tab-bar className="fixed inset-x-0 bottom-0 z-30 border-t border-border/60 bg-background/90 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden focus-mode:hidden">
        <ul className="grid" style={{ gridTemplateColumns: `repeat(${tabs.length + 1}, minmax(0, 1fr))` }}>
          {tabs.map((item) => {
            const active = isActive(pathname, item.href);
            const Icon = item.icon;
            return (
              <NavEntry key={item.key} menu={() => navMenu(item)}>
                <Link
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex h-16 flex-col items-center justify-center gap-1 text-[11px] transition-colors",
                    active ? "text-primary" : "text-muted-foreground",
                  )}
                >
                  <span className="relative">
                    <Icon className="size-5" />
                    <TabCount navKey={item.key} />
                  </span>
                  {t(`nav.${item.key}`)}
                </Link>
              </NavEntry>
            );
          })}
          <li>
            <button
              type="button"
              onClick={() => setMoreOpen(true)}
              className={cn(
                "flex h-16 w-full flex-col items-center justify-center gap-1 text-[11px]",
                moreActive ? "text-primary" : "text-muted-foreground",
              )}
            >
              <Ellipsis className="size-5" />
              {t("nav.more")}
            </button>
          </li>
        </ul>
      </nav>

      <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
        <SheetContent side="bottom" className="rounded-t-2xl pb-[env(safe-area-inset-bottom)]">
          <SheetHeader>
            <SheetTitle>{t("nav.more")}</SheetTitle>
          </SheetHeader>
          <ul className="space-y-1 px-4 pb-6">
            {more.map((item) => {
              const Icon = item.icon;
              return (
                <NavEntry key={item.key} menu={() => navMenu(item)}>
                  <Link
                    href={item.href}
                    onClick={() => setMoreOpen(false)}
                    className={cn(
                      "flex h-12 items-center gap-3 rounded-xl px-3 text-base",
                      isActive(pathname, item.href) ? "bg-accent text-accent-foreground" : "hover:bg-muted",
                    )}
                  >
                    <Icon className="size-5" />
                    <span className="flex-1">{t(`nav.${item.key}`)}</span>
                    <TabCount navKey={item.key} inline />
                  </Link>
                </NavEntry>
              );
            })}
            <li>
              <Link
                href="/settings#navigation"
                onClick={() => setMoreOpen(false)}
                className="flex h-12 items-center gap-3 rounded-xl px-3 text-base text-muted-foreground hover:bg-muted"
              >
                <SlidersHorizontal className="size-5" />
                {t("nav.customize")}
              </Link>
            </li>
          </ul>
        </SheetContent>
      </Sheet>
    </>
  );
}

