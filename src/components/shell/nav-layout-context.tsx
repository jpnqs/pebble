"use client";

import { createContext, useContext, useMemo, useState } from "react";
import { DEFAULT_NAV_LAYOUT, type NavLayout } from "./nav-layout";

type NavLayoutState = { layout: NavLayout; setLayout: (layout: NavLayout) => void };

const NavLayoutContext = createContext<NavLayoutState | null>(null);

/**
 * The signed-in user's navigation layout. Seeded from the server (`user_settings.nav`) and changed
 * locally by the settings card, so the sidebar and tab bar update before the save finishes.
 */
export function NavLayoutProvider({ initial, children }: { initial: NavLayout; children: React.ReactNode }) {
  const [layout, setLayout] = useState(initial);
  // A newer layout from the server (another device, a revalidation): adopt it.
  const initialKey = JSON.stringify(initial);
  const [seenKey, setSeenKey] = useState(initialKey);
  if (initialKey !== seenKey) {
    setSeenKey(initialKey);
    setLayout(initial);
  }
  const value = useMemo(() => ({ layout, setLayout }), [layout]);
  return <NavLayoutContext.Provider value={value}>{children}</NavLayoutContext.Provider>;
}

/** Current layout; the default outside the app shell. */
export function useNavLayout(): NavLayout {
  return useContext(NavLayoutContext)?.layout ?? DEFAULT_NAV_LAYOUT;
}

/** Layout plus a setter, for the settings card. */
export function useNavLayoutState(): NavLayoutState {
  const ctx = useContext(NavLayoutContext);
  if (!ctx) throw new Error("useNavLayoutState must be used inside <NavLayoutProvider>");
  return ctx;
}
