"use client";

import type { MenuContent } from "./menu";
import { itemMenu } from "./store";
import { useMenuGesture } from "./use-menu-gesture";

/**
 * Gives an item a context menu: spread `props` on its outermost element. Right-click, press and
 * hold, and Shift F10 / the menu key all open the same actions. An item with a "⋯" button spreads
 * `trigger` on it. Without `build` (or when it returns null) there is no menu.
 *
 * ```tsx
 * const menu = useItemMenu(() => ({ title: person.name, groups: [[{ id: "open", … }]] }));
 * return <li {...menu.props}>… <Button {...menu.trigger}>⋯</Button></li>;
 * ```
 */
export function useItemMenu(
  build: (() => MenuContent | null) | undefined,
  {
    selected,
    onOpen,
    draggable = false,
  }: {
    /** For lists with a keyboard selection: whether this item is the selected one. */
    selected?: boolean;
    /** The menu opened: highlight the item it is about. */
    onOpen?: () => void;
    /** A hold picks this item up on touch screens: the menu opens when it is let go in place. */
    draggable?: boolean;
  } = {},
) {
  function open(at: { x: number; y: number; touch: boolean }, from: Element | null) {
    if (build && itemMenu.open(at, build, from)) onOpen?.();
  }
  const gesture = useMenuGesture(({ x, y, touch }) => open({ x, y, touch }, null), { onRelease: draggable });
  const trigger = {
    "aria-haspopup": "menu" as const,
    // The press itself already closes an open menu: remember it, so a second click only closes.
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => itemMenu.press(e.currentTarget),
    onClick: (e: React.MouseEvent<HTMLElement>) => {
      if (itemMenu.pressedOpen(e.currentTarget)) return;
      const box = e.currentTarget.getBoundingClientRect();
      open({ x: box.left, y: box.bottom + 2, touch: window.matchMedia("(pointer: coarse)").matches }, e.currentTarget);
    },
  };
  if (!build) return { props: {}, trigger };
  return { props: { ...gesture, "data-item-menu": selected === undefined ? "" : selected ? "selected" : "idle" }, trigger };
}
