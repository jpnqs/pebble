"use client";

import { CommandIcon, Download, EyeOff, Gamepad2, MessageCircle, Focus, Inbox, Keyboard, Mic, Moon, Plus, Sunrise, type LucideIcon } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { DropdownMenu as DropdownMenuPrimitive } from "radix-ui";
import { toast } from "sonner";
import { useAiAvailable } from "@/components/ai/use-ai-available";
import { runHref } from "@/features/routines/lib/href";
import { toggleFocusMode } from "@/components/shell/focus-mode";
import { useQuickAdd } from "@/components/shell/quick-add";
import { useShell } from "@/components/shell/shell-context";
import { SHORTCUTS } from "@/components/shell/shortcuts";
import { Shortcut } from "@/components/shortcut";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { openQuickAdd } from "@/features/quick-add/use-quick-add";
import { useSpeechSupported } from "@/lib/speech/use-speech-to-text";
import { cn } from "@/lib/utils";
import { pebbleMode } from "@/features/pebble/store";
import { buddyChat } from "./chat/store";
import { buddyHelp, type BuddyHelpItem } from "./help";
import { installPebble, useInstallWay } from "./install";
import { setBuddyHidden } from "./store";

type Side = "top" | "right" | "bottom" | "left";

/**
 * The buddy's right-click bubble: it suggests what fits the moment and shows how to do the rest,
 * shortcut included, so it teaches as it helps. Anchored to the buddy (an invisible trigger covering
 * it); opened by the parent on `contextmenu`, which also covers the context-menu key and long-press.
 */
export function BuddyHelp({ open, onOpenChange, side }: { open: boolean; onOpenChange: (open: boolean) => void; side: Side }) {
  const t = useTranslations("buddy.help");
  const tb = useTranslations("buddy");
  const router = useRouter();
  const path = usePathname();
  const quickAdd = useQuickAdd();
  const { setPaletteOpen, setHelpOpen } = useShell();
  const voice = useSpeechSupported();
  const ai = useAiAvailable() === true;
  const installWay = useInstallWay();
  // Only read the clock while the bubble is open (it's rebuilt each time it opens).
  const help = open ? buddyHelp({ hour: new Date().getHours(), path, voice, ai, install: installWay !== null }) : null;

  const actions: Record<BuddyHelpItem, { icon: LucideIcon; shortcut?: string; run: () => void }> = {
    chat: { icon: MessageCircle, shortcut: SHORTCUTS.buddyChat, run: () => buddyChat.open() },
    planDay: { icon: Sunrise, run: () => router.push(runHref("morning", path)) },
    wrapUp: { icon: Moon, run: () => router.push(runHref("evening", path)) },
    sortInbox: { icon: Inbox, run: () => router.push(runHref("inbox", path)) },
    quickAdd: { icon: Plus, shortcut: SHORTCUTS.quickAdd, run: quickAdd },
    voiceAdd: { icon: Mic, shortcut: SHORTCUTS.voiceAdd, run: () => openQuickAdd("", undefined, { voice: true }) },
    search: { icon: CommandIcon, shortcut: SHORTCUTS.palette, run: () => setPaletteOpen(true) },
    focus: { icon: Focus, shortcut: SHORTCUTS.focusMode, run: toggleFocusMode },
    shortcuts: { icon: Keyboard, shortcut: SHORTCUTS.help, run: () => setHelpOpen(true) },
    play: { icon: Gamepad2, shortcut: SHORTCUTS.pebbleMode, run: () => pebbleMode.open() },
    install: {
      icon: Download,
      run: () => void installPebble().then((r) => r === "installed" && toast.success(tb("install.done"))),
    },
    hide: {
      icon: EyeOff,
      run: () => {
        setBuddyHidden(true);
        toast(tb("hidden"), { action: { label: t("undo"), onClick: () => setBuddyHidden(false) } });
      },
    },
  };

  const item = (id: BuddyHelpItem, featured = false) => {
    const a = actions[id];
    const Icon = a.icon;
    return (
      <DropdownMenuItem
        key={id}
        // Let the bubble close first, so dialogs it opens get focus.
        onSelect={() => setTimeout(a.run, 0)}
        className={cn("gap-2.5 rounded-xl px-2.5 py-2", featured && "bg-primary/10 font-medium text-primary focus:bg-primary/15 focus:text-primary")}
      >
        <Icon className={featured ? "text-primary" : undefined} />
        <span className="flex-1">{t(`items.${id}`)}</span>
        {a.shortcut && <Shortcut keys={a.shortcut} className="ml-3 hidden md:inline-flex" />}
      </DropdownMenuItem>
    );
  };

  return (
    <DropdownMenu open={open} onOpenChange={onOpenChange}>
      <DropdownMenuTrigger asChild>
        <span aria-hidden tabIndex={-1} className="pointer-events-none absolute inset-0" />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side={side}
        align="center"
        sideOffset={6}
        collisionPadding={8}
        // Keep focus on the buddy instead of the invisible trigger when it closes.
        onCloseAutoFocus={(e) => e.preventDefault()}
        // overflow-visible so the tail isn't clipped (the list is short enough not to scroll).
        className="w-64 overflow-visible rounded-2xl p-1.5 shadow-lg"
      >
        {/* The speech bubble's tail, pointing at the buddy. */}
        <DropdownMenuPrimitive.Arrow width={16} height={8} className="fill-popover" />
        {help && (
          <>
            <DropdownMenuLabel className="px-2.5 pt-1.5 pb-2 text-sm leading-snug font-normal text-foreground">
              {t(`intro.${help.intro}`)}
            </DropdownMenuLabel>
            {help.suggestion && item(help.suggestion, true)}
            {help.items.filter((id) => id !== "hide").map((id) => item(id))}
            <DropdownMenuSeparator />
            {item("hide")}
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
