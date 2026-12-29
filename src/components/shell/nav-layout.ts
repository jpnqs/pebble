import { ALL_NAV, PRIMARY_NAV, SECONDARY_NAV, type NavKey } from "./nav";

/**
 * How someone arranged their navigation (stored per account in `user_settings.nav`). Pure: shared by
 * the server (normalizing what's stored), the shell (rendering) and the settings card (editing).
 *
 * - `order`: every place plus one divider, top to bottom. The divider splits the sidebar into two
 *   groups; the phone uses the same order.
 * - `hidden`: places left out of the sidebar, the tab bar and "More" (still reachable from the
 *   palette and `g` shortcuts).
 * - `tabs`: up to `MAX_TABS` places in the phone tab bar, kept in `order`; the rest go under "More".
 */
export const NAV_DIVIDER = "divider";
export type NavSlot = NavKey | typeof NAV_DIVIDER;
export type NavLayout = { order: NavSlot[]; hidden: NavKey[]; tabs: NavKey[] };

/** Room in the phone tab bar next to "More". */
export const MAX_TABS = 4;

const KEYS = new Set<string>(ALL_NAV.map((n) => n.key));
const isKey = (v: unknown): v is NavKey => typeof v === "string" && KEYS.has(v);

export const DEFAULT_NAV_LAYOUT: NavLayout = {
  order: [...PRIMARY_NAV.map((n) => n.key), NAV_DIVIDER, ...SECONDARY_NAV.map((n) => n.key)],
  hidden: [],
  tabs: ALL_NAV.filter((n) => n.mobile).map((n) => n.key),
};

function unique<T>(items: T[]) {
  return [...new Set(items)];
}

/** Sort keys by their place in `order`. */
function inOrder(keys: NavKey[], order: NavSlot[]) {
  return [...keys].sort((a, b) => order.indexOf(a) - order.indexOf(b));
}

/**
 * Any stored value → a valid layout. Unknown entries are dropped, places added in a later version
 * are appended (or put back in their default group), the divider always exists once, hidden places
 * can't be tabs and there are at most `MAX_TABS` tabs.
 */
export function normalizeNavLayout(raw: unknown): NavLayout {
  const value = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const list = (v: unknown) => (Array.isArray(v) ? v : []);

  let order: NavSlot[] = unique(list(value.order).filter((v): v is NavSlot => isKey(v) || v === NAV_DIVIDER));
  if (order.length === 0) order = [...DEFAULT_NAV_LAYOUT.order];
  if (!order.includes(NAV_DIVIDER)) order.push(NAV_DIVIDER);
  // Places this layout doesn't know yet: primary ones before the divider, the rest at the end.
  for (const key of DEFAULT_NAV_LAYOUT.order) {
    if (key === NAV_DIVIDER || order.includes(key)) continue;
    if (PRIMARY_NAV.some((n) => n.key === key)) order.splice(order.indexOf(NAV_DIVIDER), 0, key);
    else order.push(key);
  }

  const hidden = unique(list(value.hidden).filter(isKey));
  const storedTabs = Array.isArray(value.tabs) ? value.tabs : DEFAULT_NAV_LAYOUT.tabs;
  const tabs = inOrder(unique(storedTabs.filter(isKey)).filter((k) => !hidden.includes(k)), order).slice(0, MAX_TABS);
  return { order, hidden: inOrder(hidden, order), tabs };
}

export function isDefaultNavLayout(layout: NavLayout) {
  return JSON.stringify(normalizeNavLayout(layout)) === JSON.stringify(DEFAULT_NAV_LAYOUT);
}

/** Move a place (or the divider) up (-1) or down (+1); unchanged at either end. */
export function moveNavSlot(layout: NavLayout, slot: NavSlot, delta: -1 | 1): NavLayout {
  const from = layout.order.indexOf(slot);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= layout.order.length) return layout;
  const order = [...layout.order];
  [order[from], order[to]] = [order[to]!, order[from]!];
  return normalizeNavLayout({ ...layout, order });
}

/** Move a place one step past what is shown next to it: a visible place or the line between the groups. */
export function moveNavVisible(layout: NavLayout, key: NavKey, delta: -1 | 1): NavLayout {
  const from = layout.order.indexOf(key);
  const seen = (slot: NavSlot | undefined) => slot === NAV_DIVIDER || (slot !== undefined && !layout.hidden.includes(slot));
  let to = from + delta;
  while (to >= 0 && to < layout.order.length && !seen(layout.order[to])) to += delta;
  if (from < 0 || to < 0 || to >= layout.order.length) return layout;
  const next = moveNavSlotTo(layout, key, to);
  // An empty group isn't drawn, so crossing the line can change nothing on screen: that is no move.
  return JSON.stringify(sidebarGroups(next)) === JSON.stringify(sidebarGroups(layout)) ? layout : next;
}

/** Move a place (or the divider) to a position in `order` (dropped by drag and drop). */
export function moveNavSlotTo(layout: NavLayout, slot: NavSlot, index: number): NavLayout {
  const from = layout.order.indexOf(slot);
  const to = Math.max(0, Math.min(layout.order.length - 1, index));
  if (from < 0 || from === to) return layout;
  const order = layout.order.filter((s) => s !== slot);
  order.splice(to, 0, slot);
  return normalizeNavLayout({ ...layout, order });
}

/** Show or hide a place. Hiding one also takes it out of the tab bar. */
export function toggleNavHidden(layout: NavLayout, key: NavKey): NavLayout {
  const hidden = layout.hidden.includes(key) ? layout.hidden.filter((k) => k !== key) : [...layout.hidden, key];
  return normalizeNavLayout({ ...layout, hidden });
}

/** Whether a place can be added to the tab bar right now. */
export function canAddTab(layout: NavLayout, key: NavKey) {
  return !layout.tabs.includes(key) && !layout.hidden.includes(key) && layout.tabs.length < MAX_TABS;
}

/** Pin a place to the phone tab bar or move it back under "More". Adding past `MAX_TABS` is a no-op. */
export function toggleNavTab(layout: NavLayout, key: NavKey): NavLayout {
  if (layout.tabs.includes(key)) return normalizeNavLayout({ ...layout, tabs: layout.tabs.filter((k) => k !== key) });
  if (!canAddTab(layout, key)) return layout;
  return normalizeNavLayout({ ...layout, tabs: [...layout.tabs, key] });
}

/** Sidebar groups, top to bottom: visible places split at the divider (empty groups dropped). */
export function sidebarGroups(layout: NavLayout): NavKey[][] {
  const groups: NavKey[][] = [[]];
  for (const slot of layout.order) {
    if (slot === NAV_DIVIDER) groups.push([]);
    else if (!layout.hidden.includes(slot)) groups.at(-1)!.push(slot);
  }
  return groups.filter((g) => g.length > 0);
}

/** Visible places that aren't tabs, in order: the phone's "More" sheet. */
export function moreKeys(layout: NavLayout): NavKey[] {
  return layout.order.filter((s): s is NavKey => s !== NAV_DIVIDER && !layout.hidden.includes(s) && !layout.tabs.includes(s));
}
