"use client";

import {
  DndContext,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type Modifier,
  type UniqueIdentifier,
} from "@dnd-kit/core";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ChevronDown, ChevronUp, Ellipsis, Eye, EyeOff, GripVertical, RotateCcw, Smartphone } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useId, useRef } from "react";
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

/** One control column; the header labels and every row share it so they line up. */
const column = "size-9 shrink-0 pointer-coarse:size-10";
/** The two labelled columns are a bit wider than their buttons, so "Tab bar" and "Shown" don't touch. */
const labelledColumn = "flex w-12 shrink-0 justify-center pointer-coarse:w-13";
const iconButton = cn(column, "rounded-lg text-muted-foreground");
/** Move buttons stay out of the way on desktop until the row is hovered or focused (drag is the main way). */
const moveButton = cn(
  iconButton,
  "pointer-fine:opacity-0 pointer-fine:group-hover/row:opacity-100 pointer-fine:group-focus-within/row:opacity-100",
);
/** Quick edits (a drag, a few toggles) are saved together once things settle. */
const SAVE_DELAY_MS = 600;

/** Rows only move up and down. */
const verticalOnly: Modifier = ({ transform }) => ({ ...transform, x: 0 });

/**
 * Settings card for the sidebar and phone tab bar: one list in sidebar order (the phone follows
 * it). Changes show in the shell at once and are saved together a moment later; a failed save
 * goes back to the last saved layout.
 */
export function NavSettingsCard() {
  const t = useTranslations("settings");
  const tn = useTranslations("nav");
  const { layout, setLayout } = useNavLayoutState();

  const saved = useRef(layout);
  const pending = useRef<{ layout: NavLayout; done?: () => void } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  async function flush(quiet = false) {
    clearTimeout(timer.current);
    const job = pending.current;
    pending.current = null;
    if (!job) return;
    const res = await saveNavLayout(job.layout).catch(() => ({ ok: false as const, error: "network" }));
    if (!res.ok) {
      setLayout(saved.current);
      toast.error(t("saveError"));
      return;
    }
    saved.current = job.layout;
    if (quiet) return;
    if (job.done) job.done();
    else toast.success(t("saved"), { id: "settings-saved", duration: 1500 });
  }

  // Leaving the page right after a change still saves it.
  const flushRef = useRef(flush);
  useEffect(() => {
    flushRef.current = flush;
  });
  useEffect(() => () => void flushRef.current(true), []);

  function apply(next: NavLayout, done?: () => void) {
    if (next === layout) return;
    setLayout(next);
    pending.current = { layout: next, done };
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), SAVE_DELAY_MS);
  }

  function reset() {
    const previous = layout;
    apply(DEFAULT_NAV_LAYOUT, () =>
      toast(t("navigation.resetDone"), { action: { label: t("navigation.undo"), onClick: () => apply(previous) } }),
    );
  }

  const move = (slot: NavSlot, delta: -1 | 1) => apply(moveNavSlot(layout, slot, delta));
  const nameOf = (slot: UniqueIdentifier) => (slot === NAV_DIVIDER ? t("navigation.divider") : tn(slot as Exclude<NavSlot, "divider">));
  const position = (slot: UniqueIdentifier | undefined) => ({ position: layout.order.indexOf(slot as NavSlot) + 1, count: layout.order.length });

  // Stable id, so dnd-kit's generated aria ids match between server and client.
  const dndId = useId();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 6 } }),
  );
  const announcements: Announcements = {
    onDragStart: ({ active }) => t("navigation.announce.start", { name: nameOf(active.id) }),
    onDragOver: ({ active, over }) => over ? t("navigation.announce.over", { name: nameOf(active.id), ...position(over.id) }) : undefined,
    onDragEnd: ({ active, over }) => over ? t("navigation.announce.end", { name: nameOf(active.id), ...position(over.id) }) : undefined,
    onDragCancel: ({ active }) => t("navigation.announce.cancel", { name: nameOf(active.id) }),
  };

  function onDragEnd(e: DragEndEvent) {
    if (!e.over || e.active.id === e.over.id) return;
    apply(moveNavSlotTo(layout, e.active.id as NavSlot, layout.order.indexOf(e.over.id as NavSlot)));
  }

  return (
    <Section id="navigation" title={t("navigation.title")} description={t("navigation.description")}>
      <div className="space-y-4">
        <div className="space-y-3">
          <p className="flex items-start gap-2 text-xs text-muted-foreground">
            <Smartphone className="mt-px size-3.5 shrink-0" />
            {t("navigation.phoneHint", { max: MAX_TABS })}
          </p>
          <TabBarPreview layout={layout} />
        </div>

        <div>
          {/* Column labels over the row controls. */}
          <div aria-hidden className="-mx-2 flex items-center gap-2 pr-2 pl-0.5 text-[11px] text-muted-foreground">
            <span className="flex-1" />
            <div className="flex">
              <span className={cn(labelledColumn, "whitespace-nowrap")}>{t("navigation.columnTab")}</span>
              <span className={cn(labelledColumn, "whitespace-nowrap")}>{t("navigation.columnShown")}</span>
              <span className={cn(column, "h-auto!")} />
              <span className={cn(column, "h-auto!")} />
            </div>
          </div>

          <DndContext
            id={dndId}
            sensors={sensors}
            collisionDetection={closestCenter}
            modifiers={[verticalOnly]}
            accessibility={{ announcements, screenReaderInstructions: { draggable: t("navigation.announce.instructions") } }}
            onDragEnd={onDragEnd}
          >
            <SortableContext items={layout.order} strategy={verticalListSortingStrategy}>
              <ul className="-mx-2 mt-1 space-y-0.5">
                {layout.order.map((slot, i) => {
                  const name = nameOf(slot);
                  const moves = (
                    <>
                      <Button
                        variant="ghost"
                        size="icon"
                        className={cn(moveButton, i === 0 && "pointer-fine:invisible")}
                        disabled={i === 0}
                        aria-label={t("navigation.moveUp", { name })}
                        onClick={() => move(slot, -1)}
                      >
                        <ChevronUp />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className={cn(moveButton, i === layout.order.length - 1 && "pointer-fine:invisible")}
                        disabled={i === layout.order.length - 1}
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
                        <div className="flex min-w-0 flex-1 items-center gap-3" title={t("navigation.dividerHint")}>
                          <span className="flex-1 border-t border-dashed border-border" aria-hidden />
                          <span className="shrink-0 text-xs text-muted-foreground">{name}</span>
                          <span className="flex-1 border-t border-dashed border-border" aria-hidden />
                        </div>
                        <div className="flex shrink-0 items-center">{moves}</div>
                      </SortableSlot>
                    );
                  }

                  const Icon = navItem(slot).icon;
                  const hidden = layout.hidden.includes(slot);
                  const tab = layout.tabs.includes(slot);
                  // A full tab bar: the button stays usable and explains why instead of doing nothing.
                  const tabsFull = !tab && !hidden && !canAddTab(layout, slot);
                  return (
                    <SortableSlot key={slot} slot={slot} name={name} onKeyDown={onKeyDown}>
                      <div className={cn("flex min-w-0 flex-1 items-center gap-2.5 text-sm", hidden && "text-muted-foreground")}>
                        <Icon className={cn("size-4 shrink-0", hidden && "opacity-60")} />
                        <span className="truncate">{name}</span>
                        {hidden && (
                          // Phones have no room for it next to four buttons; the crossed-out eye says the same.
                          <span className="shrink-0 rounded-md bg-muted px-1.5 py-0.5 text-[11px] leading-none text-muted-foreground max-sm:hidden">
                            {t("navigation.hiddenLabel")}
                          </span>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center">
                        <span className={labelledColumn}>
                          <Button
                            variant="ghost"
                            size="icon"
                            className={cn(iconButton, tab && "bg-accent text-primary hover:bg-accent hover:text-primary")}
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
                        </span>
                        <span className={labelledColumn}>
                          <Button
                            variant="ghost"
                            size="icon"
                            className={cn(iconButton, hidden && "text-muted-foreground/60")}
                            aria-pressed={!hidden}
                            aria-label={hidden ? t("navigation.show", { name }) : t("navigation.hide", { name })}
                            onClick={() => apply(toggleNavHidden(layout, slot))}
                          >
                            {hidden ? <EyeOff /> : <Eye />}
                          </Button>
                        </span>
                        {moves}
                      </div>
                    </SortableSlot>
                  );
                })}
              </ul>
            </SortableContext>
          </DndContext>
        </div>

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

/**
 * A small copy of the phone tab bar, so it can be arranged from a computer. Phones show the real
 * one at the bottom of the screen, so it's left out there.
 */
function TabBarPreview({ layout }: { layout: NavLayout }) {
  const t = useTranslations("settings.navigation");
  const tn = useTranslations("nav");
  const items = [...layout.tabs.map((key) => ({ key, label: tn(key), Icon: navItem(key).icon })), { key: "more", label: tn("more"), Icon: Ellipsis }];
  return (
    <figure className="max-md:hidden">
      <figcaption className="sr-only">{t("preview")}</figcaption>
      <ul
        aria-label={t("preview")}
        className="mx-auto grid max-w-sm rounded-2xl border border-border/70 bg-background px-1 shadow-xs"
        style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
      >
        {items.map(({ key, label, Icon }) => (
          <li key={key} className="flex h-14 min-w-0 flex-col items-center justify-center gap-1 text-[10px] text-muted-foreground">
            <Icon className="size-4" />
            <span className="max-w-full truncate px-0.5">{label}</span>
          </li>
        ))}
      </ul>
    </figure>
  );
}

/** A row that can be dragged by its grip. Keyboard users move rows with the buttons or Alt+↑/↓ instead. */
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
        "group/row relative flex items-center gap-2 rounded-lg py-1 pr-2 pl-0.5 transition-colors hover:bg-muted/50",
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
        className="grid h-9 w-6 shrink-0 cursor-grab touch-none place-items-center rounded-md text-muted-foreground/50 transition-colors group-hover/row:text-muted-foreground hover:text-foreground active:cursor-grabbing pointer-coarse:h-10"
      >
        <GripVertical className="size-4" />
      </button>
      {children}
    </li>
  );
}
