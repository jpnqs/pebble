/**
 * What the buddy offers when right-clicked: an opening line and a short list of things to do, led by
 * whatever fits the moment (plan the morning, wrap up the evening, sort the inbox). Pure: tested in
 * help.test.ts.
 */

export type BuddyHelpItem =
  | "chat"
  | "planDay"
  | "wrapUp"
  | "sortInbox"
  | "quickAdd"
  | "voiceAdd"
  | "search"
  | "focus"
  | "shortcuts"
  | "play"
  | "install"
  | "hide";

export type BuddyHelp = {
  /** Key under `buddy.help.intro`. */
  intro: "morning" | "evening" | "inbox" | "default";
  /** The suggestion that fits the moment, shown first. */
  suggestion: BuddyHelpItem | null;
  items: BuddyHelpItem[];
};

export function buddyHelp({
  hour,
  path,
  voice,
  ai = false,
  install = false,
}: {
  hour: number;
  path: string;
  voice: boolean;
  /** The user saved an Anthropic key, so the chat can answer. */
  ai?: boolean;
  /** Pebble can be installed as an app here (and isn't yet). */
  install?: boolean;
}): BuddyHelp {
  const suggestion: { intro: BuddyHelp["intro"]; item: BuddyHelpItem | null } = path.startsWith("/inbox")
    ? { intro: "inbox", item: "sortInbox" }
    : hour >= 5 && hour < 11
      ? { intro: "morning", item: "planDay" }
      : hour >= 17 && hour < 23
        ? { intro: "evening", item: "wrapUp" }
        : { intro: "default", item: null };

  const items: BuddyHelpItem[] = [...(ai ? (["chat"] as const) : []), "quickAdd", ...(voice ? (["voiceAdd"] as const) : []), "play", "search", "focus", "shortcuts", ...(install ? (["install"] as const) : []), "hide"];
  return { intro: suggestion.intro, suggestion: suggestion.item, items };
}
