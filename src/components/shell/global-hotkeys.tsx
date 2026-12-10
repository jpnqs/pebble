"use client";

import { useRouter } from "next/navigation";
import { useHotkeys, type Hotkey } from "@/lib/keyboard/use-hotkeys";
import { useQuickAdd } from "./quick-add";
import { useShell } from "./shell-context";
import { NAV_SHORTCUTS, SHORTCUTS } from "./shortcuts";

export function GlobalHotkeys() {
  const router = useRouter();
  const quickAdd = useQuickAdd();
  const { paletteOpen, setPaletteOpen, setHelpOpen } = useShell();

  const hotkeys: Hotkey[] = [
    { keys: SHORTCUTS.palette, handler: () => setPaletteOpen(!paletteOpen), allowInInput: true },
    { keys: SHORTCUTS.quickAdd, handler: quickAdd },
    { keys: SHORTCUTS.quickAddAlt, handler: quickAdd },
    { keys: SHORTCUTS.help, handler: () => setHelpOpen(true) },
    ...NAV_SHORTCUTS.map((n) => ({ keys: n.keys, handler: () => router.push(n.href) })),
  ];
  useHotkeys(hotkeys);
  return null;
}
