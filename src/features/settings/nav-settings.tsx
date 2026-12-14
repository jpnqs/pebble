"use client";

import { ChevronDown, ChevronUp, Eye, EyeOff, RotateCcw, Smartphone } from "lucide-react";
import { useTranslations } from "next-intl";
import { useTransition } from "react";
import { toast } from "sonner";
import { navItem } from "@/components/shell/nav";
import {
  canAddTab,
  DEFAULT_NAV_LAYOUT,
  isDefaultNavLayout,
  MAX_TABS,
  moveNavSlot,
  NAV_DIVIDER,
  toggleNavHidden,
  toggleNavTab,
  type NavLayout,
  type NavSlot,
} from "@/components/shell/nav-layout";
import { useNavLayoutState } from "@/components/shell/nav-layout-context";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { saveNavLayout } from "./actions";
import { Section } from "./section";

const iconButton = "size-9 rounded-lg text-muted-foreground pointer-coarse:size-10";

/**
 * Settings card for the sidebar and phone tab bar: one list in sidebar order (the phone follows
 * it). Each change shows in the shell at once and saves on its own; failures roll back.
 */
export function NavSettingsCard() {
  const t = useTranslations("settings");
  const tn = useTranslations("nav");
  const { layout, setLayout } = useNavLayoutState();
  const [, startTransition] = useTransition();

  function apply(next: NavLayout, done?: () => void) {
    if (next === layout) return;
    const previous = layout;
    setLayout(next);
    startTransition(async () => {
      const res = await saveNavLayout(next).catch(() => ({ ok: false as const, error: "network" }));
      if (!res.ok) {
        setLayout(previous);
        toast.error(t("saveError"));
        return;
      }
      if (done) done();
      else toast.success(t("saved"), { id: "settings-saved", duration: 1500 });
    });
  }

  function reset() {
    const previous = layout;
    apply(DEFAULT_NAV_LAYOUT, () =>
      toast(t("navigation.resetDone"), { action: { label: t("navigation.undo"), onClick: () => apply(previous) } }),
    );
  }

  function move(slot: NavSlot, delta: -1 | 1) {
    apply(moveNavSlot(layout, slot, delta));
  }

  return (
    <Section id="navigation" title={t("navigation.title")} description={t("navigation.description")}>
      <div className="space-y-3">
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <Smartphone className="size-3.5 shrink-0" />
          {t("navigation.phoneHint", { max: MAX_TABS })}
        </p>
        <ul className="-mx-2 space-y-0.5">
          {layout.order.map((slot, i) => {
            const first = i === 0;
            const last = i === layout.order.length - 1;
            const name = slot === NAV_DIVIDER ? t("navigation.divider") : tn(slot);
            const arrows = (
              <>
                <Button
                  variant="ghost"
                  size="icon"
                  className={iconButton}
                  disabled={first}
                  aria-label={t("navigation.moveUp", { name })}
                  onClick={() => move(slot, -1)}
                >
                  <ChevronUp />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className={iconButton}
                  disabled={last}
                  aria-label={t("navigation.moveDown", { name })}
                  onClick={() => move(slot, 1)}
                >
                  <ChevronDown />
                </Button>
              </>
            );
            // Alt+↑/↓ anywhere in a row moves it; focus stays on the same button as the row moves.
            const onKeyDown = (e: React.KeyboardEvent) => {
              if (!e.altKey || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
              e.preventDefault();
              move(slot, e.key === "ArrowUp" ? -1 : 1);
            };

            if (slot === NAV_DIVIDER) {
              return (
                <li key={slot} onKeyDown={onKeyDown} className="flex items-center gap-3 rounded-lg px-2 py-1">
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <span className="h-px flex-1 border-t border-dashed border-border" aria-hidden />
                    <span className="shrink-0 text-xs text-muted-foreground" title={t("navigation.dividerHint")}>
                      {name}
                    </span>
                    <span className="h-px flex-1 border-t border-dashed border-border" aria-hidden />
                  </div>
                  <div className="flex shrink-0 items-center">
                    {/* Keeps the arrows in line with the places' arrows. */}
                    <span className="size-9 pointer-coarse:size-10" aria-hidden />
                    <span className="size-9 pointer-coarse:size-10" aria-hidden />
                    {arrows}
                  </div>
                </li>
              );
            }

            const item = navItem(slot);
            const Icon = item.icon;
            const hidden = layout.hidden.includes(slot);
            const tab = layout.tabs.includes(slot);
            // A full tab bar: the button stays focusable and explains why instead of silently doing nothing.
            const tabsFull = !tab && !hidden && !canAddTab(layout, slot);
            return (
              <li
                key={slot}
                onKeyDown={onKeyDown}
                className="flex items-center gap-3 rounded-lg px-2 py-1 transition-colors hover:bg-muted/50"
              >
                <div className={cn("flex min-w-0 flex-1 items-center gap-2.5 text-sm", hidden && "text-muted-foreground/70")}>
                  <Icon className="size-4 shrink-0" />
                  <span className={cn("truncate", hidden && "line-through decoration-muted-foreground/40")}>{name}</span>
                  {hidden && <span className="shrink-0 text-xs text-muted-foreground">{t("navigation.hiddenLabel")}</span>}
                </div>
                <div className="flex shrink-0 items-center">
                  <Button
                    variant="ghost"
                    size="icon"
                    className={cn(
                      iconButton,
                      tab && "bg-accent text-primary hover:bg-accent hover:text-primary",
                      tabsFull && "opacity-40",
                    )}
                    aria-pressed={tab}
                    disabled={hidden}
                    aria-disabled={tabsFull || undefined}
                    aria-label={tab ? t("navigation.unpinTab", { name }) : t("navigation.pinTab", { name })}
                    title={tabsFull ? t("navigation.tabsFull", { max: MAX_TABS }) : undefined}
                    onClick={() => {
                      if (tabsFull) return void toast(t("navigation.tabsFull", { max: MAX_TABS }), { id: "nav-tabs-full" });
                      apply(toggleNavTab(layout, slot));
                    }}
                  >
                    <Smartphone />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className={iconButton}
                    aria-pressed={!hidden}
                    aria-label={hidden ? t("navigation.show", { name }) : t("navigation.hide", { name })}
                    onClick={() => apply(toggleNavHidden(layout, slot))}
                  >
                    {hidden ? <EyeOff /> : <Eye />}
                  </Button>
                  {arrows}
                </div>
              </li>
            );
          })}
        </ul>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground max-md:hidden">{t("navigation.keysHint")}</p>
          {!isDefaultNavLayout(layout) && (
            <Button variant="ghost" size="sm" className="ml-auto text-muted-foreground" onClick={reset}>
              <RotateCcw /> {t("navigation.reset")}
            </Button>
          )}
        </div>
      </div>
    </Section>
  );
}
