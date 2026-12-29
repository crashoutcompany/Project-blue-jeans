import { getClosetGarmentsCached } from "@/lib/garments/get-closet-garments-cached";
import {
  loadGarmentWearCounts,
  withWearCounts,
} from "@/lib/garments/wear-counts";
import { loadOutfitRatingsForPlanning } from "@/lib/outfits/outfit-ratings";
import { loadConfirmedWearsSince } from "@/lib/outfits/recent-wears";
import {
  buildTryNewCombos,
  type TryNewCombo,
} from "@/lib/outfits/try-something-new";

/** Earlier than any wear, so every confirmed day counts. */
const ALL_TIME_ISO = "1970-01-01";

/**
 * Today → Try something new. `null` when it could not be loaded, so the section
 * is left out instead of taking Today down or claiming there is nothing to try.
 */
export async function loadTrySomethingNew(
  userId: string,
): Promise<TryNewCombo[] | null> {
  try {
    const [garments, wearCounts, wears, ratings] = await Promise.all([
      getClosetGarmentsCached(userId),
      loadGarmentWearCounts(userId),
      loadConfirmedWearsSince(userId, ALL_TIME_ISO),
      loadOutfitRatingsForPlanning(userId),
    ]);
    // A set the Wearer disliked is never offered, like one already worn.
    const dislikedSets = ratings
      .filter((r) => r.rating === "dislike")
      .map((r) => r.garmentIds);
    return buildTryNewCombos(withWearCounts(garments, wearCounts), [
      ...wears.map((w) => w.garmentIds),
      ...dislikedSets,
    ]);
  } catch (e) {
    console.error("[today] try something new failed", e);
    return null;
  }
}
