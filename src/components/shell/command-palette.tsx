"use client";

import { Keyboard, LogOut, Monitor, Moon, Plus, Sun, SunMoon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useTheme } from "next-themes";
import { Shortcut } from "@/components/shortcut";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { signOut } from "@/lib/auth-client";
import { ALL_NAV } from "./nav";
import { useQuickAdd } from "./quick-add";
import { useShell } from "./shell-context";
import { goToShortcut, SHORTCUTS } from "./shortcuts";

/**
 * Ctrl/⌘ K palette. Every action in the app should eventually be reachable from here;
 * new features add their commands to a group below.
 */
export function CommandPalette() {
  const t = useTranslations();
  const router = useRouter();
  const quickAdd = useQuickAdd();
  const { resolvedTheme, setTheme } = useTheme();
  const { paletteOpen, setPaletteOpen, setHelpOpen } = useShell();

  /** Close the palette first, then run the command. */
  const run = (fn: () => void) => () => {
    setPaletteOpen(false);
    fn();
  };

  return (
    <CommandDialog
      open={paletteOpen}
      onOpenChange={setPaletteOpen}
      title={t("palette.placeholder")}
      description={t("palette.placeholder")}
    >
      <Command loop>
      <CommandInput placeholder={t("palette.placeholder")} />
      <CommandList>
        <CommandEmpty>{t("palette.empty")}</CommandEmpty>

        <CommandGroup heading={t("palette.groupActions")}>
          <CommandItem onSelect={run(quickAdd)}>
            <Plus /> {t("palette.quickAdd")}
            <Shortcut keys={SHORTCUTS.quickAdd} className="ml-auto" />
          </CommandItem>
          <CommandItem onSelect={run(() => setHelpOpen(true))}>
            <Keyboard /> {t("palette.showShortcuts")}
            <Shortcut keys={SHORTCUTS.help} className="ml-auto" />
          </CommandItem>
        </CommandGroup>

        <CommandSeparator />
        <CommandGroup heading={t("palette.groupNavigation")}>
          {ALL_NAV.map((item) => {
            const Icon = item.icon;
            return (
              <CommandItem key={item.key} value={`go ${t(`nav.${item.key}`)}`} onSelect={run(() => router.push(item.href))}>
                <Icon /> {t(`nav.${item.key}`)}
                {item.goKey && <Shortcut keys={goToShortcut(item.goKey)} className="ml-auto" />}
              </CommandItem>
            );
          })}
        </CommandGroup>

        <CommandSeparator />
        <CommandGroup heading={t("palette.groupPreferences")}>
          <CommandItem onSelect={run(() => setTheme(resolvedTheme === "dark" ? "light" : "dark"))}>
            <SunMoon /> {t("palette.toggleTheme")}
          </CommandItem>
          <CommandItem onSelect={run(() => setTheme("light"))}>
            <Sun /> {t("shell.theme")}: {t("shell.themeLight")}
          </CommandItem>
          <CommandItem onSelect={run(() => setTheme("dark"))}>
            <Moon /> {t("shell.theme")}: {t("shell.themeDark")}
          </CommandItem>
          <CommandItem onSelect={run(() => setTheme("system"))}>
            <Monitor /> {t("shell.theme")}: {t("shell.themeSystem")}
          </CommandItem>
          <CommandItem
            onSelect={run(async () => {
              await signOut();
              router.replace("/sign-in");
              router.refresh();
            })}
          >
            <LogOut /> {t("auth.signOut")}
          </CommandItem>
        </CommandGroup>
      </CommandList>
      </Command>
    </CommandDialog>
  );
}
