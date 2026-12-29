"use server";

import { z } from "zod";

import { assertAdmittedForServerAction } from "@/lib/auth/admitted";
import {
  outfitRatingSchema,
  type OutfitRating,
} from "@/lib/outfits/outfit-rating";
import {
  clearOutfitRatings,
  loadOutfitRatings,
  saveOutfitRating,
} from "@/lib/outfits/outfit-ratings";
import { logServerError } from "@/lib/server/safe-client-error";

/** Keys are garment set keys: comma-joined lowercase uuids. */
const ratingKeySchema = z
  .string()
  .min(1)
  .max(12 * 37)
  .regex(/^[0-9a-f-]+(,[0-9a-f-]+)*$/);

export type RatingSnapshot = { key: string; rating: OutfitRating };

/**
 * The signed-in Wearer's ratings (key + rating only), for the thumbs on every
 * surface. The user always comes from the session, never from the client.
 */
export async function listMyOutfitRatings(): Promise<
  { ok: true; ratings: RatingSnapshot[] } | { ok: false; message: string }
> {
  const gate = await assertAdmittedForServerAction();
  if (!gate.ok) return { ok: false, message: gate.message };
  try {
    const ratings = await loadOutfitRatings(gate.userId);
    return {
      ok: true,
      ratings: ratings.map((r) => ({ key: r.key, rating: r.rating })),
    };
  } catch (e) {
    logServerError("listMyOutfitRatings", e);
    return { ok: false, message: "Could not load your ratings." };
  }
}

/**
 * Thumbs up / down on a whole outfit. `rating` is the state to store, not a
 * toggle, so repeated or reordered taps settle on the last one; `null` clears.
 * Nothing is revalidated: the look on screen stays put (a dislike is
 * remembered for next time, not replaced now).
 */
export async function rateOutfit(
  garmentIds: string[],
  rating: OutfitRating | null,
): Promise<
  { ok: true; key: string; rating: OutfitRating | null } | { ok: false; message: string }
> {
  const gate = await assertAdmittedForServerAction();
  if (!gate.ok) return { ok: false, message: gate.message };
  const parsedRating = outfitRatingSchema.nullable().safeParse(rating);
  if (!parsedRating.success || !Array.isArray(garmentIds)) {
    return { ok: false, message: "Invalid rating." };
  }
  return saveOutfitRating(gate.userId, garmentIds, parsedRating.data);
}

/** Settings: clear one rating. */
export async function clearOutfitRating(
  key: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const gate = await assertAdmittedForServerAction();
  if (!gate.ok) return { ok: false, message: gate.message };
  const parsed = ratingKeySchema.safeParse(key);
  if (!parsed.success) return { ok: false, message: "Invalid rating." };
  return clearOutfitRatings(gate.userId, parsed.data);
}

/** Settings: clear every rating. */
export async function clearAllOutfitRatings(): Promise<
  { ok: true } | { ok: false; message: string }
> {
  const gate = await assertAdmittedForServerAction();
  if (!gate.ok) return { ok: false, message: gate.message };
  return clearOutfitRatings(gate.userId);
}
