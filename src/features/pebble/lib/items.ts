/** Things Pebble can wear or play with, and what unlocks them. Pure (tested). */

export const SLOTS = ["hat", "face", "neck", "ball", "backdrop"] as const;
export type Slot = (typeof SLOTS)[number];

export type Item = { id: string; slot: Slot; level?: number; achievement?: string };

export const ITEMS = [
  { id: "tennis", slot: "ball", level: 1 },
  { id: "soft", slot: "backdrop", level: 1 },
  { id: "partyHat", slot: "hat", level: 2 },
  { id: "roundGlasses", slot: "face", level: 3 },
  { id: "bowTie", slot: "neck", level: 4 },
  { id: "beanie", slot: "hat", level: 5 },
  { id: "meadow", slot: "backdrop", level: 5 },
  { id: "scarf", slot: "neck", level: 6 },
  { id: "sunglasses", slot: "face", level: 7 },
  { id: "beachBall", slot: "ball", level: 8 },
  { id: "flower", slot: "hat", level: 9 },
  { id: "wizardHat", slot: "hat", level: 10 },
  { id: "beach", slot: "backdrop", level: 10 },
  { id: "leafCrown", slot: "hat", level: 11 },
  { id: "monocle", slot: "face", level: 12 },
  { id: "headphones", slot: "hat", level: 13 },
  { id: "bell", slot: "neck", level: 14 },
  { id: "night", slot: "backdrop", level: 16 },
  { id: "snowflakePendant", slot: "neck", level: 17 },
  { id: "heroMask", slot: "face", level: 18 },
  { id: "crown", slot: "hat", level: 20 },
  { id: "starBall", slot: "ball", achievement: "catch25" },
] as const satisfies readonly Item[];

export type ItemId = (typeof ITEMS)[number]["id"];
export type Outfit = Partial<Record<Slot, ItemId>>;
/** What Pebble has when nothing is chosen. */
export const DEFAULT_OUTFIT = { ball: "tennis", backdrop: "soft" } as const satisfies Outfit;

const byId = new Map<string, Item>(ITEMS.map((i) => [i.id, i]));
export const itemById = (id: string) => byId.get(id);

export function isUnlocked(item: Item, level: number, achievements: Record<string, unknown>) {
  if (item.achievement) return item.achievement in achievements;
  return level >= (item.level ?? 1);
}

export function unlockedItems(level: number, achievements: Record<string, unknown>): ItemId[] {
  return ITEMS.filter((i) => isUnlocked(i, level, achievements)).map((i) => i.id);
}

/** Drops anything unknown, in the wrong slot, or locked. */
export function cleanOutfit(outfit: unknown, level: number, achievements: Record<string, unknown>): Outfit {
  const out: Outfit = {};
  if (!outfit || typeof outfit !== "object") return out;
  for (const slot of SLOTS) {
    const id = (outfit as Record<string, unknown>)[slot];
    const item = typeof id === "string" ? byId.get(id) : undefined;
    if (item && item.slot === slot && isUnlocked(item, level, achievements)) out[slot] = item.id as ItemId;
  }
  return out;
}
