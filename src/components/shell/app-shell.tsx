"use client";

import { ItemMenuHost } from "@/components/item-menu/host";
import { Buddy } from "@/features/buddy/buddy";
import { BuddyChat } from "@/features/buddy/chat/buddy-chat";
import { InstallDialog } from "@/features/buddy/install-dialog";
import { ConnectionsHost } from "@/features/connections/connections-host";
import { FocusHost } from "@/features/focus/focus-host";
import { MindfulHost } from "@/features/mindful/nudge-host";
import { CheckInHost } from "@/features/mood/check-in-host";
import { PebbleModeHost } from "@/features/pebble/pebble-mode-host";
import { QuickAddHost } from "@/features/quick-add/host";
import { SettingsHost } from "@/features/settings/host";
import { TaskDetailHost } from "@/features/tasks/detail-host";
import { CommandPalette } from "./command-palette";
import { FocusModeAttribute } from "./focus-mode";
import { FocusModeBar } from "./focus-mode-bar";
import { GlobalHotkeys } from "./global-hotkeys";
import { MobileTabBar, MobileTopBar } from "./mobile-nav";
import type { NavLayout } from "./nav-layout";
import { NavCountsProvider, type NavCounts } from "./nav-counts";
import { NavLayoutProvider } from "./nav-layout-context";
import { ShellProvider, type ShellUser } from "./shell-context";
import { ShortcutsDialog } from "./shortcuts-dialog";
import { Sidebar } from "./sidebar";

export function AppShell({
  user,
  nav,
  counts,
  children,
}: {
  user: ShellUser;
  nav: NavLayout;
  counts: NavCounts;
  children: React.ReactNode;
}) {
  return (
    <ShellProvider user={user}>
      <NavLayoutProvider initial={nav}>
        <NavCountsProvider counts={counts}>
        <div className="flex min-h-dvh">
          <Sidebar />
          <div className="flex min-w-0 flex-1 flex-col">
            <MobileTopBar />
            <main className="mx-auto w-full max-w-3xl flex-1 px-4 has-[[data-wide-page]]:max-w-7xl pt-6 pb-28 transition-[padding] md:px-8 md:pt-10 md:pb-10 focus-mode:max-w-2xl focus-mode:pt-12 focus-mode:pb-32 md:focus-mode:pt-20">
              {children}
            </main>
          </div>
        </div>
        <MobileTabBar />
        <FocusModeAttribute />
        <FocusModeBar />
        <GlobalHotkeys />
        <CommandPalette />
        <ShortcutsDialog />
        <QuickAddHost />
        <TaskDetailHost />
        <ItemMenuHost />
        <SettingsHost />
        <Buddy />
        <BuddyChat />
        <InstallDialog />
        <PebbleModeHost />
        <FocusHost />
        <ConnectionsHost />
        <MindfulHost />
        <CheckInHost />
        </NavCountsProvider>
      </NavLayoutProvider>
    </ShellProvider>
  );
}
