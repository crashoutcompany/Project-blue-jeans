import type { ClothingCardData } from "@/lib/garments/types";
import { garmentSetKey } from "@/lib/outfits/garment-set-key";
import {
  countLookSlots,
  lookStackError,
} from "@/lib/outfits/look-composition";

export const MIN_TRY_NEW_COMBOS = 3;
export const MAX_TRY_NEW_COMBOS = 5;

/** A look needs one of each; also the order pieces are listed in a combo. */
const REQUIRED_SLOTS = ["tops", "bottoms", "shoes"] as const;

export type TryNewCombo = {
  /** The low-wear piece this combo is built around. */
  anchorId: string;
  /** Anchor first, then the pieces that complete the look. */
  garments: ClothingCardData[];
};

/** Pieces suggestions may use: not retired and not flagged by the Wearer. */
export function isSuggestable(g: ClothingCardData): boolean {
  return !g.retired && !g.neverSuggest && !g.markedForRetirement;
}

/**
 * Up to {@link MAX_TRY_NEW_COMBOS} looks, each built around a different
 * low-wear piece (fewest wears first, then longest in the Closet) and completed
 * to one top, one bottom, and one pair of shoes. Partners are the pieces used
 * least in this batch, then the most worn, so a neglected piece sits next to
 * proven ones. Weather is ignored. A garment set the Wearer already wore is
 * never offered. Returns [] when fewer than {@link MIN_TRY_NEW_COMBOS} fit.
 *
 * `garments` is newest first (Closet order), each with its `wearCount`.
 */
export function buildTryNewCombos(
  garments: readonly ClothingCardData[],
  wornSets: readonly (readonly string[])[] = [],
): TryNewCombo[] {
  const oldestFirst = garments.filter(isSuggestable).reverse();
  const wears = (g: ClothingCardData) => g.wearCount ?? 0;
  const categoryById = new Map(oldestFirst.map((g) => [g.id, g.category]));
  const takenSets = new Set(wornSets.map((ids) => garmentSetKey([...ids])));
  const batchUses = new Map<string, number>();
  const uses = (g: ClothingCardData) => batchUses.get(g.id) ?? 0;

  // Also keeps the search below from walking every pairing for nothing.
  if (REQUIRED_SLOTS.some((s) => !oldestFirst.some((g) => g.category === s))) {
    return [];
  }

  function completeLook(
    picked: ClothingCardData[],
    slots: readonly string[],
  ): ClothingCardData[] | null {
    const [slot, ...rest] = slots;
    if (!slot) {
      const ids = picked.map((g) => g.id);
      if (takenSets.has(garmentSetKey(ids))) return null;
      return lookStackError(countLookSlots(ids, categoryById)) ? null : picked;
    }
    const candidates = oldestFirst
      .filter((g) => g.category === slot)
      .sort((a, b) => uses(a) - uses(b) || wears(b) - wears(a));
    for (const candidate of candidates) {
      const look = completeLook([...picked, candidate], rest);
      if (look) return look;
    }
    return null;
  }

  const combos: TryNewCombo[] = [];
  const anchors = [...oldestFirst].sort((a, b) => wears(a) - wears(b));
  for (const anchor of anchors) {
    if (combos.length === MAX_TRY_NEW_COMBOS) break;
    const look = completeLook(
      [anchor],
      REQUIRED_SLOTS.filter((slot) => slot !== anchor.category),
    );
    if (!look) continue;
    takenSets.add(garmentSetKey(look.map((g) => g.id)));
    for (const g of look) batchUses.set(g.id, uses(g) + 1);
    combos.push({ anchorId: anchor.id, garments: look });
  }

  return combos.length >= MIN_TRY_NEW_COMBOS ? combos : [];
}
