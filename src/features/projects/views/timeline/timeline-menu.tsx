"use client";

import { Check, ChevronLeft, ChevronRight, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Fragment, useRef, useState } from "react";
import { Shortcut } from "@/components/shortcut";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import type { ISODate } from "../../lib/timeline";

/** What was right-clicked or held: a thing on the chart, or the chart itself. `day` is the day under the pointer. */
export type MenuTarget = { kind: "phase" | "milestone" | "task"; id: string; day: ISODate | null } | { kind: "chart"; day: ISODate | null };

export type MenuItem = {
  id: string;
  label: string;
  icon?: LucideIcon;
  /** A colour dot in front of the label. */
  dot?: string;
  shortcut?: string;
  disabled?: boolean;
  destructive?: boolean;
  /** Makes it a tick (on / off). */
  checked?: boolean;
  onSelect: () => void;
};
export type MenuSub = { id: string; label: string; icon: LucideIcon; items: MenuItem[] };
export type MenuEntry = MenuItem | MenuSub;
/** Groups are separated by a line; empty ones are skipped. */
export type MenuContent = { title: string; about?: string; groups: MenuEntry[][] };

export type MenuState = { open: boolean; nonce: number; x: number; y: number; touch: boolean; target: MenuTarget };

const isSub = (e: MenuEntry): e is MenuSub => "items" in e;

/** One list of actions, two looks: a menu at the pointer for a mouse or the keyboard, a bottom sheet with big rows for touch. */
export function TimelineMenu({ state, content, onClose }: { state: MenuState; content: MenuContent; onClose: () => void }) {
  const props = { state, content: { ...content, groups: content.groups.filter((g) => g.length > 0) }, onClose };
  // A new key per opening: a second right-click elsewhere opens a fresh menu there.
  return state.touch ? <TouchMenu key={state.nonce} {...props} /> : <PointerMenu key={state.nonce} {...props} />;
}

type LookProps = { state: MenuState; content: MenuContent; onClose: () => void };

function PointerMenu({ state, content, onClose }: LookProps) {
  return (
    // Not modal, so a right-click elsewhere moves the menu instead of only closing it.
    <DropdownMenu modal={false} open={state.open} onOpenChange={(open) => !open && onClose()}>
      <DropdownMenuTrigger asChild>
        <span aria-hidden className="pointer-events-none fixed size-0" style={{ left: state.x, top: state.y }} />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        aria-label={content.title}
        sideOffset={2}
        collisionPadding={8}
        className="w-60"
        // The trigger is only a point; focus stays with whatever the action opened, or goes nowhere.
        onCloseAutoFocus={(e) => e.preventDefault()}
        onContextMenu={(e) => e.preventDefault()}
      >
        <DropdownMenuLabel className="truncate">{content.title}</DropdownMenuLabel>
        {content.groups.map((group, i) => (
          <Fragment key={group[0]!.id}>
            {i > 0 && <DropdownMenuSeparator />}
            {group.map((entry) =>
              isSub(entry) ? (
                <DropdownMenuSub key={entry.id}>
                  <DropdownMenuSubTrigger>
                    <entry.icon />
                    {entry.label}
                  </DropdownMenuSubTrigger>
                  <DropdownMenuSubContent collisionPadding={8} className="max-h-(--radix-dropdown-menu-content-available-height) max-w-64 min-w-44 overflow-y-auto">
                    {entry.items.map((item) => (
                      <PointerItem key={item.id} item={item} />
                    ))}
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
              ) : (
                <PointerItem key={entry.id} item={entry} />
              ),
            )}
          </Fragment>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function PointerItem({ item }: { item: MenuItem }) {
  const inside = (
    <>
      <Mark item={item} />
      <span className="min-w-0 flex-1 truncate">{item.label}</span>
    </>
  );
  if (item.checked !== undefined) {
    return (
      <DropdownMenuCheckboxItem checked={item.checked} disabled={item.disabled} onSelect={item.onSelect}>
        {inside}
      </DropdownMenuCheckboxItem>
    );
  }
  return (
    <DropdownMenuItem disabled={item.disabled} variant={item.destructive ? "destructive" : "default"} onSelect={item.onSelect}>
      {inside}
      {item.shortcut && <Shortcut keys={item.shortcut} className="ml-2 shrink-0" />}
    </DropdownMenuItem>
  );
}

function Mark({ item }: { item: MenuItem }) {
  if (item.dot) return <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: item.dot }} />;
  return item.icon ? <item.icon /> : null;
}

const ROW =
  "flex min-h-12 w-full items-center gap-3 rounded-lg px-3 text-left text-base outline-none active:bg-accent focus-visible:bg-accent disabled:opacity-40 [&_svg]:size-5 [&_svg]:shrink-0";

function TouchMenu({ state, content, onClose }: LookProps) {
  const t = useTranslations("projects.timeline.menu");
  const [subId, setSubId] = useState<string | null>(null);
  // Runs once the sheet is gone, so an editor or dialog it opens isn't closed along with it.
  const chosen = useRef<(() => void) | null>(null);
  const sub = content.groups.flat().find((e): e is MenuSub => isSub(e) && e.id === subId);

  const row = (item: MenuItem) => (
    <button
      key={item.id}
      type="button"
      disabled={item.disabled}
      aria-pressed={item.checked}
      onClick={() => {
        chosen.current = item.onSelect;
        onClose();
      }}
      className={cn(ROW, item.destructive ? "text-destructive" : "[&_svg]:text-muted-foreground")}
    >
      <Mark item={item} />
      <span className="min-w-0 flex-1 truncate">{item.label}</span>
      {item.checked && <Check className="text-primary!" />}
    </button>
  );

  return (
    <Sheet open={state.open} onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        side="bottom"
        showCloseButton={false}
        className="outline-none max-h-[80dvh] gap-0 rounded-t-2xl pb-[max(0.75rem,env(safe-area-inset-bottom))]"
        onOpenAutoFocus={(e) => {
          // No highlighted first row under the finger; the sheet itself takes the focus.
          e.preventDefault();
          (e.currentTarget as HTMLElement).focus();
        }}
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          chosen.current?.();
          chosen.current = null;
        }}
      >
        <span aria-hidden className="mx-auto mt-2 h-1 w-9 shrink-0 rounded-full bg-muted-foreground/30" />
        <div className="flex shrink-0 items-center gap-1 border-b px-5 pt-2 pb-3">
          {sub && (
            <button type="button" onClick={() => setSubId(null)} aria-label={t("back")} className="-ml-3 grid size-10 shrink-0 place-items-center rounded-full outline-none active:bg-accent focus-visible:bg-accent">
              <ChevronLeft className="size-5" />
            </button>
          )}
          <div className="min-w-0">
            <SheetTitle className="truncate">{sub ? sub.label : content.title}</SheetTitle>
            <SheetDescription className={cn("truncate text-xs tabular-nums", !sub && !content.about && "sr-only")}>
              {sub ? content.title : (content.about ?? t("label"))}
            </SheetDescription>
          </div>
        </div>
        <div className="min-h-0 overflow-y-auto overscroll-contain px-2 pt-1">
          {sub
            ? sub.items.map(row)
            : content.groups.map((group, i) => (
                <div key={group[0]!.id} className={cn(i > 0 && "mt-1 border-t pt-1")}>
                  {group.map((entry) =>
                    isSub(entry) ? (
                      <button key={entry.id} type="button" onClick={() => setSubId(entry.id)} className={cn(ROW, "[&_svg]:text-muted-foreground")}>
                        <entry.icon />
                        <span className="min-w-0 flex-1 truncate">{entry.label}</span>
                        <ChevronRight />
                      </button>
                    ) : (
                      row(entry)
                    ),
                  )}
                </div>
              ))}
        </div>
      </SheetContent>
    </Sheet>
  );
}
