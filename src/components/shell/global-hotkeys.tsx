"use client";

import { usePathname, useRouter } from "next/navigation";
import { useHotkeys, type Hotkey } from "@/lib/keyboard/use-hotkeys";
import { buddyChat } from "@/features/buddy/chat/store";
import { startFocus } from "@/features/focus/commands";
import { checkInDialog } from "@/features/mood/store";
import { pebbleMode } from "@/features/pebble/store";
import { runHref } from "@/features/routines/lib/href";
import { openQuickAdd } from "@/features/quick-add/use-quick-add";
import { setFocusMode, toggleFocusMode, useFocusMode } from "./focus-mode";
import { useQuickAdd } from "./quick-add";
import { useShell } from "./shell-context";
import { NAV_SHORTCUTS, SHORTCUTS } from "./shortcuts";

export function GlobalHotkeys() {
  const router = useRouter();
  const pathname = usePathname();
  const quickAdd = useQuickAdd();
  const { paletteOpen, setPaletteOpen, setHelpOpen } = useShell();
  const focusMode = useFocusMode();

  const hotkeys: Hotkey[] = [
    {
      keys: SHORTCUTS.palette,
      handler: () => setPaletteOpen(!paletteOpen),
      allowInInput: true,
    },
    { keys: SHORTCUTS.quickAdd, handler: quickAdd },
    { keys: SHORTCUTS.quickAddAlt, handler: quickAdd },
    { keys: SHORTCUTS.help, handler: () => setHelpOpen(true) },
    { keys: SHORTCUTS.focusMode, handler: toggleFocusMode },
    {
      keys: SHORTCUTS.voiceAdd,
      handler: () => openQuickAdd("", undefined, { voice: true }),
    },
    { keys: SHORTCUTS.buddyChat, handler: buddyChat.toggle },
    { keys: SHORTCUTS.pebbleMode, handler: pebbleMode.open },
    { keys: SHORTCUTS.breathe, handler: () => router.push(runHref("breathe", pathname)) },
    { keys: SHORTCUTS.focusSession, handler: startFocus },
    { keys: SHORTCUTS.moodCheckIn, handler: checkInDialog.open },
    // Only bound while focus mode is on, so Esc stays untouched everywhere else.
    ...(focusMode
      ? [
          {
            keys: "escape",
            handler: () => {
              // Leave focus mode with Esc, unless an open dialog, sheet or menu is using Esc itself.
              const busy = document.querySelector(
                '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"], [role="menu"][data-state="open"], [data-radix-popper-content-wrapper]',
              );
              if (!busy) setFocusMode(false);
            },
          },
        ]
      : []),
    ...NAV_SHORTCUTS.map((n) => ({
      keys: n.keys,
      handler: () => router.push(n.href),
    })),
  ];
  useHotkeys(hotkeys);
  return null;
}
