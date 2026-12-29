"use client";

import { createContext, useContext } from "react";
import { cn } from "@/lib/utils";
import type { NavKey } from "./nav";

/** Numbers shown next to places in the navigation (only the Inbox has one so far). */
export type NavCounts = Partial<Record<NavKey, number>>;

const NavCountsContext = createContext<NavCounts>({});

export function NavCountsProvider({ counts, children }: { counts: NavCounts; children: React.ReactNode }) {
  return <NavCountsContext.Provider value={counts}>{children}</NavCountsContext.Provider>;
}

export function useNavCount(key: NavKey): number {
  return useContext(NavCountsContext)[key] ?? 0;
}

/** A small count pill; renders nothing for zero. `floating` pins it to the corner of an icon (tab bar). */
export function NavCountBadge({ value, floating, className }: { value: number; floating?: boolean; className?: string }) {
  if (value <= 0) return null;
  return (
    <span
      className={cn(
        "grid h-4 min-w-4 place-items-center rounded-full bg-primary/15 px-1 text-[10px] leading-none font-medium text-primary tabular-nums",
        floating && "absolute -top-1.5 -right-2.5 bg-primary text-primary-foreground",
        className,
      )}
    >
      {value > 99 ? "99+" : value}
    </span>
  );
}
