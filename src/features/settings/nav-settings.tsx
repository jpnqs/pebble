"use client";

import { DndContext, PointerSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ChevronDown, ChevronUp, Eye, EyeOff, GripVertical, RotateCcw, Smartphone } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useTransition } from "react";
import { toast } from "sonner";
import { navItem } from "@/components/shell/nav";
import {
  canAddTab,
  DEFAULT_NAV_LAYOUT,
  isDefaultNavLayout,
  MAX_TABS,
  moveNavSlot,
  moveNavSlotTo,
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

  // Stable id, so dnd-kit's generated aria ids match between server and client.
  const dndId = useId();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 6 } }),
  );

  function onDragEnd(e: DragEndEvent) {
    if (!e.over || e.active.id === e.over.id) return;
    apply(moveNavSlotTo(layout, e.active.id as NavSlot, layout.order.indexOf(e.over.id as NavSlot)));
  }

  return (
    <Section id="navigation" title={t("navigation.title")} description={t("navigation.description")}>
      <div className="space-y-3">
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <Smartphone className="size-3.5 shrink-0" />
          {t("navigation.phoneHint", { max: MAX_TABS })}
        </p>
        <DndContext id={dndId} sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={layout.order} strategy={verticalListSortingStrategy}>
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
                    <SortableSlot key={slot} slot={slot} name={name} onKeyDown={onKeyDown}>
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
                    </SortableSlot>
                  );
                }

                const item = navItem(slot);
                const Icon = item.icon;
                const hidden = layout.hidden.includes(slot);
                const tab = layout.tabs.includes(slot);
                // A full tab bar: the button stays focusable and explains why instead of silently doing nothing.
                const tabsFull = !tab && !hidden && !canAddTab(layout, slot);
                return (
                  <SortableSlot key={slot} slot={slot} name={name} onKeyDown={onKeyDown}>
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
                  </SortableSlot>
                );
              })}
            </ul>
          </SortableContext>
        </DndContext>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground">
            {t("navigation.dragHint")} <span className="max-md:hidden">{t("navigation.keysHint")}</span>
          </p>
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

/** A row that can be dragged by its grip. Keyboard users move rows with the arrows or Alt+↑/↓ instead. */
function SortableSlot({
  slot,
  name,
  onKeyDown,
  children,
}: {
  slot: NavSlot;
  name: string;
  onKeyDown: (e: React.KeyboardEvent) => void;
  children: React.ReactNode;
}) {
  const t = useTranslations("settings.navigation");
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: slot });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      onKeyDown={onKeyDown}
      className={cn(
        "relative flex items-center gap-2 rounded-lg py-1 pr-2 pl-0.5 transition-colors hover:bg-muted/50",
        isDragging && "z-10 bg-card shadow-md ring-1 ring-border hover:bg-card",
      )}
    >
      <button
        type="button"
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        tabIndex={-1}
        aria-label={t("dragHandle", { name })}
        className="grid h-9 w-6 shrink-0 cursor-grab touch-none place-items-center rounded-md text-muted-foreground/50 hover:text-foreground active:cursor-grabbing pointer-coarse:h-10"
      >
        <GripVertical className="size-4" />
      </button>
      {children}
    </li>
  );
}
