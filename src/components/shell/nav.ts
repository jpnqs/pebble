import {
  CalendarRange,
  Cloud,
  FolderKanban,
  Hourglass,
  Inbox,
  ListTodo,
  NotebookPen,
  Sunrise,
  Sun,
  Users,
  type LucideIcon,
} from "lucide-react";

export type NavKey =
  | "all"
  | "inbox"
  | "today"
  | "week"
  | "projects"
  | "someday"
  | "waiting"
  | "people"
  | "meetings"
  | "routines";

export type NavItem = {
  key: NavKey;
  href: `/${string}`;
  icon: LucideIcon;
  /** Second key of the `g <key>` go-to sequence. */
  goKey?: string;
  /** Shown in the mobile bottom bar (others live under "More"). */
  mobile?: boolean;
};

/** Planning places: where tasks live. */
export const PRIMARY_NAV: NavItem[] = [
  { key: "inbox", href: "/inbox", icon: Inbox, goKey: "i", mobile: true },
  { key: "today", href: "/today", icon: Sun, goKey: "t", mobile: true },
  { key: "week", href: "/week", icon: CalendarRange, goKey: "w", mobile: true },
  { key: "projects", href: "/projects", icon: FolderKanban, goKey: "p", mobile: true },
  { key: "someday", href: "/someday", icon: Cloud, goKey: "s" },
];

/** Rhythm and work context: every task, routines, follow-ups, people and meetings. */
export const SECONDARY_NAV: NavItem[] = [
  { key: "all", href: "/tasks", icon: ListTodo, goKey: "a" },
  { key: "routines", href: "/routines", icon: Sunrise, goKey: "r" },
  { key: "waiting", href: "/waiting", icon: Hourglass, goKey: "o" },
  { key: "people", href: "/people", icon: Users, goKey: "e" },
  { key: "meetings", href: "/meetings", icon: NotebookPen, goKey: "m" },
];

export const ALL_NAV = [...PRIMARY_NAV, ...SECONDARY_NAV];

export function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}
