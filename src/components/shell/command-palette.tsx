"use client";

import { Focus, Keyboard, LogOut, Mic, Monitor, Moon, Plus, Settings, Sun, SunMoon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useTheme } from "next-themes";
import { Fragment, useMemo, useState } from "react";
import { Shortcut } from "@/components/shortcut";
import {
  Command,
  CommandDialog,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { useBuddyCommands } from "@/features/buddy/commands";
import { usePebbleCommands } from "@/features/pebble/commands";
import { useMeetingsCommands } from "@/features/meetings/commands";
import { useMindfulCommands } from "@/features/mindful/commands";
import { useFocusCommands } from "@/features/focus/commands";
import { useMoodCommands } from "@/features/mood/commands";
import { useConnectionsCommands } from "@/features/connections/commands";
import { usePeopleCommands } from "@/features/people/commands";
import { useProjectsCommands } from "@/features/projects/commands";
import { useQuickAddCommands } from "@/features/quick-add/commands";
import { useRoutinesCommands } from "@/features/routines/commands";
import { PaletteSearch } from "@/features/search/palette-results";
import { setPaletteQuery } from "@/features/search/query-store";
import { useSettingsCommands } from "@/features/settings/commands";
import { useTasksCommands } from "@/features/tasks/commands";
import { openQuickAdd } from "@/features/quick-add/use-quick-add";
import { useSpeechSupported } from "@/lib/speech/use-speech-to-text";
import { useWeekCommands } from "@/features/week/commands";
import { signOut } from "@/lib/auth-client";
import { COMMAND_GROUPS, type CommandGroup as Group, type PaletteCommand } from "./commands";
import { toggleFocusMode, useFocusMode } from "./focus-mode";
import { ALL_NAV } from "./nav";
import { useQuickAdd } from "./quick-add";
import { useShell } from "./shell-context";
import { paletteScore } from "@/lib/search/palette-score";
import { goToShortcut, SHORTCUTS } from "./shortcuts";

/** Built-in shell commands: quick add, navigation, theme, account. */
function useShellCommands(): PaletteCommand[] {
  const t = useTranslations();
  const router = useRouter();
  const quickAdd = useQuickAdd();
  const { resolvedTheme, setTheme } = useTheme();
  const { setHelpOpen } = useShell();
  const focusMode = useFocusMode();
  const voice = useSpeechSupported();

  return [
    { id: "quick-add", group: "create", label: t("palette.quickAdd"), icon: Plus, shortcut: SHORTCUTS.quickAdd, run: quickAdd },
    ...(voice
      ? [
          {
            id: "voice-add",
            group: "create",
            label: t("palette.voiceAdd"),
            icon: Mic,
            keywords: ["speech", "dictate", "talk", "microphone"],
            shortcut: SHORTCUTS.voiceAdd,
            run: () => openQuickAdd("", undefined, { voice: true }),
          } satisfies PaletteCommand,
        ]
      : []),
    {
      id: "focus-mode",
      group: "actions",
      label: focusMode ? t("palette.focusModeOff") : t("palette.focusModeOn"),
      icon: Focus,
      keywords: ["zen", "distraction", "calm"],
      shortcut: SHORTCUTS.focusMode,
      run: toggleFocusMode,
    },
    {
      id: "shortcuts",
      group: "actions",
      label: t("palette.showShortcuts"),
      icon: Keyboard,
      shortcut: SHORTCUTS.help,
      run: () => setHelpOpen(true),
    },
    ...ALL_NAV.map(
      (item): PaletteCommand => ({
        id: `go-${item.key}`,
        group: "navigation",
        label: t(`nav.${item.key}`),
        icon: item.icon,
        keywords: ["go"],
        shortcut: item.goKey ? goToShortcut(item.goKey) : undefined,
        run: () => router.push(item.href),
      }),
    ),
    {
      id: "go-settings",
      group: "navigation",
      label: t("nav.settings"),
      icon: Settings,
      keywords: ["preferences"],
      run: () => router.push("/settings"),
    },
    {
      id: "theme-toggle",
      group: "preferences",
      label: t("palette.toggleTheme"),
      icon: SunMoon,
      run: () => setTheme(resolvedTheme === "dark" ? "light" : "dark"),
    },
    { id: "theme-light", group: "preferences", label: `${t("shell.theme")}: ${t("shell.themeLight")}`, icon: Sun, run: () => setTheme("light") },
    { id: "theme-dark", group: "preferences", label: `${t("shell.theme")}: ${t("shell.themeDark")}`, icon: Moon, run: () => setTheme("dark") },
    {
      id: "theme-system",
      group: "preferences",
      label: `${t("shell.theme")}: ${t("shell.themeSystem")}`,
      icon: Monitor,
      run: () => setTheme("system"),
    },
    {
      id: "sign-out",
      group: "preferences",
      label: t("auth.signOut"),
      icon: LogOut,
      run: async () => {
        await signOut();
        router.replace("/sign-in");
        router.refresh();
      },
    },
  ];
}

/**
 * Ctrl/⌘ K palette. Every action in the app should be reachable from here:
 * features add commands in `src/features/<feature>/commands.ts`.
 */
export function CommandPalette() {
  const t = useTranslations("palette");
  const { paletteOpen, setPaletteOpen } = useShell();
  // What's typed lives in cmdk and a small store (features/search/query-store.ts), not in this
  // component's state: a keystroke re-renders only the search results, not every command.
  // The dialog unmounts its content when closed, so it always opens empty.
  const [wasOpen, setWasOpen] = useState(paletteOpen);
  if (wasOpen !== paletteOpen) {
    setWasOpen(paletteOpen);
    if (paletteOpen) setPaletteQuery("");
  }
  const setOpen = setPaletteOpen;

  const commands = [
    ...useShellCommands(),
    ...useQuickAddCommands(),
    ...useTasksCommands(),
    ...useWeekCommands(),
    ...useProjectsCommands(),
    ...usePeopleCommands(),
    ...useMeetingsCommands(),
    ...useRoutinesCommands(),
    ...useFocusCommands(),
    ...useMindfulCommands(),
    ...useMoodCommands(),
    ...useConnectionsCommands(),
    ...useSettingsCommands(),
    ...useBuddyCommands(),
    ...usePebbleCommands(),
  ];

  const commandIdKey = commands.map((c) => c.id).join("|");
  const commandIds = useMemo(() => new Set(commandIdKey.split("|")), [commandIdKey]);

  const headings: Record<Group, string> = {
    create: t("groupCreate"),
    actions: t("groupActions"),
    routines: t("groupRoutines"),
    navigation: t("groupNavigation"),
    preferences: t("groupPreferences"),
  };

  const groups = COMMAND_GROUPS.map((g) => ({ g, items: commands.filter((c) => c.group === g) })).filter(
    (x) => x.items.length > 0,
  );

  return (
    <CommandDialog open={paletteOpen} onOpenChange={setOpen} title={t("placeholder")} description={t("placeholder")}>
      <Command loop filter={paletteScore}>
        <CommandInput placeholder={t("placeholder")} onValueChange={setPaletteQuery} />
        <CommandList>
          <PaletteSearch commandIds={commandIds} onPick={() => setOpen(false)} />
          {groups.map(({ g, items }, i) => (
            <Fragment key={g}>
              {i > 0 && <CommandSeparator />}
              <CommandGroup heading={headings[g]}>
                {items.map((cmd) => {
                  const Icon = cmd.icon;
                  return (
                    <CommandItem
                      key={cmd.id}
                      value={cmd.id}
                      keywords={[cmd.label, ...(cmd.keywords ?? [])]}
                      // The item's hidden check icon would split the space and pull the shortcut to the middle.
                      className="[&>svg:last-child]:hidden"
                      onSelect={() => {
                        setOpen(false);
                        void cmd.run();
                      }}
                    >
                      <Icon /> {cmd.label}
                      {cmd.shortcut && <Shortcut keys={cmd.shortcut} className="ml-auto" />}
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            </Fragment>
          ))}
        </CommandList>
      </Command>
    </CommandDialog>
  );
}
