import { z } from "zod";

import { garmentSetKey } from "@/lib/outfits/garment-set-key";

/**
 * Thumbs up / down on a whole outfit. Client-safe: no database access here.
 * Identity is the garment set (see {@link garmentSetKey}), so every surface
 * that shows the same pieces shows the same rating.
 */
export type OutfitRating = "like" | "dislike";

export const outfitRatingSchema = z.enum(["like", "dislike"]);

/** A garment set has at least one piece; a look is far smaller than this. */
export const MAX_RATED_GARMENTS = 12;

export const ratedGarmentIdsSchema = z
  .array(z.string().uuid())
  .min(1)
  .max(MAX_RATED_GARMENTS);

/** One stored rating as the client sees it. */
export type OutfitRatingEntry = {
  key: string;
  garmentIds: string[];
  rating: OutfitRating;
  /** ISO timestamp of the last change. */
  updatedAt: string;
};

/**
 * Tapping a thumb: the other button switches to it, the active one clears.
 */
export function nextOutfitRating(
  current: OutfitRating | null,
  tapped: OutfitRating,
): OutfitRating | null {
  return current === tapped ? null : tapped;
}

/** The key two looks share when they use the same pieces; "" for none. */
export function ratingKeyForGarments(
  garmentIds: readonly string[] | undefined | null,
): string {
  return garmentSetKey([...(garmentIds ?? [])]);
}
