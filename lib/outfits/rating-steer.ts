import type { CatalogGarment } from "@/lib/ai/lookbook/catalog";
import { garmentSetKey } from "@/lib/outfits/garment-set-key";
import type { OutfitRating } from "@/lib/outfits/outfit-rating";

/** A rated garment set, newest rating first when given as a list. */
export type RatedSet = {
  garmentIds: readonly string[];
  rating: OutfitRating;
};

/** Caps keep the prompt short; the code check covers every dislike anyway. */
const MAX_PROMPT_DISLIKED = 15;
const MAX_PROMPT_LIKED = 8;
const MAX_PROMPT_PIECES = 8;
const MAX_PROMPT_PAIRINGS = 8;

/**
 * How ratings steer a planner: never the exact sets the Wearer disliked, and
 * toward the pieces and pairings of the sets they liked.
 */
export type RatingSteer = {
  /** Every disliked garment set key, available or not. */
  dislikedKeys: ReadonlySet<string>;
  /** Disliked sets the available pieces could rebuild (for the prompt). */
  disliked: string[][];
  /** Liked sets the available pieces could rebuild, newest first. */
  liked: string[][];
  /** Available piece id → how many liked sets it is in. */
  pieceWeight: ReadonlyMap<string, number>;
  /** "a|b" (sorted, both available) → how many liked sets pair them. */
  pairWeight: ReadonlyMap<string, number>;
};

export const EMPTY_RATING_STEER: RatingSteer = {
  dislikedKeys: new Set(),
  disliked: [],
  liked: [],
  pieceWeight: new Map(),
  pairWeight: new Map(),
};

function normalizedIds(ids: readonly string[]): string[] {
  const key = garmentSetKey([...ids]);
  return key ? key.split(",") : [];
}

function pairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

function bump(map: Map<string, number>, key: string) {
  map.set(key, (map.get(key) ?? 0) + 1);
}

/**
 * Build the steer for one planning call. `available` is the catalog the
 * model may pick from; liked pieces and pairings outside it are left out.
 */
export function buildRatingSteer(
  ratings: readonly RatedSet[],
  available: readonly Pick<CatalogGarment, "id">[],
): RatingSteer {
  if (ratings.length === 0) return EMPTY_RATING_STEER;
  const availableIds = new Set(available.map((g) => g.id.toLowerCase()));
  const dislikedKeys = new Set<string>();
  const disliked: string[][] = [];
  const liked: string[][] = [];
  const pieceWeight = new Map<string, number>();
  const pairWeight = new Map<string, number>();

  for (const r of ratings) {
    const ids = normalizedIds(r.garmentIds);
    if (ids.length === 0) continue;
    const allAvailable = ids.every((id) => availableIds.has(id));
    if (r.rating === "dislike") {
      dislikedKeys.add(ids.join(","));
      if (allAvailable) disliked.push(ids);
      continue;
    }
    if (allAvailable) liked.push(ids);
    const present = ids.filter((id) => availableIds.has(id));
    for (const id of present) bump(pieceWeight, id);
    for (let i = 0; i < present.length; i++) {
      for (let j = i + 1; j < present.length; j++) {
        bump(pairWeight, pairKey(present[i]!, present[j]!));
      }
    }
  }

  return { dislikedKeys, disliked, liked, pieceWeight, pairWeight };
}

/** True when `garmentIds` is exactly a set the Wearer disliked. */
export function isDislikedSet(
  garmentIds: readonly string[] | undefined,
  steer: RatingSteer,
): boolean {
  if (steer.dislikedKeys.size === 0) return false;
  const key = garmentSetKey([...(garmentIds ?? [])]);
  return key !== "" && steer.dislikedKeys.has(key);
}

/**
 * How much a look leans on what the Wearer liked: one point per liked piece
 * appearance and two per liked pairing it keeps together.
 */
export function likeScore(
  garmentIds: readonly string[] | undefined,
  steer: RatingSteer,
): number {
  if (steer.pieceWeight.size === 0) return 0;
  const ids = normalizedIds(garmentIds ?? []);
  let score = 0;
  for (const id of ids) score += steer.pieceWeight.get(id) ?? 0;
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      score += 2 * (steer.pairWeight.get(pairKey(ids[i]!, ids[j]!)) ?? 0);
    }
  }
  return score;
}

/** Looks ordered by {@link likeScore}, highest first; ties keep their order. */
export function rankByLikes<T>(
  looks: readonly T[],
  idsOf: (look: T) => readonly string[] | undefined,
  steer: RatingSteer,
): T[] {
  if (steer.pieceWeight.size === 0) return [...looks];
  return looks
    .map((look, index) => ({ look, index, score: likeScore(idsOf(look), steer) }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((x) => x.look);
}

function topByWeight(map: ReadonlyMap<string, number>, limit: number): string[] {
  return [...map.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([key]) => key);
}

/**
 * Prompt section for step 1. Empty when the Wearer has rated nothing the
 * available pieces touch.
 */
export function ratingPromptBlock(
  steer: RatingSteer,
  nameOf: (id: string) => string,
): string {
  const names = (ids: readonly string[]) => ids.map(nameOf).join(", ") || "—";
  const parts: string[] = [];

  if (steer.disliked.length > 0) {
    parts.push(
      `Disliked by the Wearer (never suggest any of these exact outfits; reusing some of the pieces is fine as long as the full set differs):\n${steer.disliked
        .slice(0, MAX_PROMPT_DISLIKED)
        .map((ids) => `- ${names(ids)}`)
        .join("\n")}`,
    );
  }
  if (steer.liked.length > 0) {
    parts.push(
      `Liked by the Wearer (lean toward these pieces and pairings; vary them rather than copying one exactly):\n${steer.liked
        .slice(0, MAX_PROMPT_LIKED)
        .map((ids) => `- ${names(ids)}`)
        .join("\n")}`,
    );
  }
  const pieces = topByWeight(steer.pieceWeight, MAX_PROMPT_PIECES);
  if (pieces.length > 0) {
    parts.push(`Pieces from liked outfits (favor these): ${names(pieces)}`);
  }
  const pairs = topByWeight(steer.pairWeight, MAX_PROMPT_PAIRINGS);
  if (pairs.length > 0) {
    parts.push(
      `Pairings from liked outfits (keep these together when they suit the day): ${pairs
        .map((p) => p.split("|").map(nameOf).join(" + "))
        .join("; ")}`,
    );
  }
  return parts.length > 0 ? `${parts.join("\n\n")}\n\n` : "";
}
