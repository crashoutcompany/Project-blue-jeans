import { z } from "zod";

import { getSql, requireSql } from "@/lib/db";
import { mediaAssetDisplayPath } from "@/lib/media/display";
import {
  ratedGarmentIdsSchema,
  ratingKeyForGarments,
  type OutfitRating,
  type OutfitRatingEntry,
} from "@/lib/outfits/outfit-rating";
import { logServerError } from "@/lib/server/safe-client-error";

/** Far above what one Wearer rates; keeps a runaway list bounded. */
const MAX_LOADED_RATINGS = 500;

const ratingRowSchema = z.object({
  garment_set_key: z.string().min(1),
  garment_ids: z.array(z.string()),
  rating: z.enum(["like", "dislike"]),
  updated_at: z.union([z.string(), z.date()]),
});

function toEntry(row: z.infer<typeof ratingRowSchema>): OutfitRatingEntry {
  return {
    key: row.garment_set_key,
    garmentIds: row.garment_ids.map((id) => id.toLowerCase()),
    rating: row.rating,
    updatedAt:
      row.updated_at instanceof Date
        ? row.updated_at.toISOString()
        : new Date(row.updated_at).toISOString(),
  };
}

/** The Wearer's ratings, newest change first. Always scoped to `userId`. */
export async function loadOutfitRatings(
  userId: string,
): Promise<OutfitRatingEntry[]> {
  const sql = getSql();
  if (!sql || !userId) return [];
  const rows = await sql`
    SELECT garment_set_key, garment_ids::text[] AS garment_ids, rating, updated_at
    FROM outfit_ratings
    WHERE user_id = ${userId}
    ORDER BY updated_at DESC, garment_set_key
    LIMIT ${MAX_LOADED_RATINGS}
  `;
  return z.array(ratingRowSchema).parse(rows).map(toEntry);
}

/**
 * Ratings for planning. A failed read plans without them rather than failing
 * the Generator or the week.
 */
export async function loadOutfitRatingsForPlanning(
  userId: string,
): Promise<OutfitRatingEntry[]> {
  try {
    return await loadOutfitRatings(userId);
  } catch (e) {
    logServerError("loadOutfitRatingsForPlanning", e);
    return [];
  }
}

export type SaveOutfitRatingResult =
  | { ok: true; key: string; rating: OutfitRating | null }
  | { ok: false; message: string };

const NOT_FOUND = "That outfit was not found.";

/**
 * Set (or clear, with `null`) the Wearer's rating for a garment set. Every
 * piece must be one of the Wearer's own garments, so a client cannot rate
 * someone else's clothes or invent ids.
 */
export async function saveOutfitRating(
  userId: string,
  garmentIds: readonly string[],
  rating: OutfitRating | null,
): Promise<SaveOutfitRatingResult> {
  if (!userId) return { ok: false, message: "Missing user id." };
  const parsed = ratedGarmentIdsSchema.safeParse([...garmentIds]);
  if (!parsed.success) return { ok: false, message: NOT_FOUND };
  const key = ratingKeyForGarments(parsed.data);
  const ids = key.split(",");

  try {
    const sql = requireSql();
    if (rating === null) {
      await sql`
        DELETE FROM outfit_ratings
        WHERE user_id = ${userId}
          AND garment_set_key = ${key}
      `;
      return { ok: true, key, rating: null };
    }
    const rows = await sql`
      INSERT INTO outfit_ratings (
        user_id, garment_set_key, garment_ids, rating, created_at, updated_at
      )
      SELECT ${userId}, ${key}, ${ids}::uuid[], ${rating}, now(), now()
      WHERE (
        SELECT count(*)
        FROM garments
        WHERE user_id = ${userId}
          AND id = ANY(${ids}::uuid[])
      ) = ${ids.length}
      ON CONFLICT (user_id, garment_set_key) DO UPDATE SET
        rating = EXCLUDED.rating,
        garment_ids = EXCLUDED.garment_ids,
        updated_at = now()
      RETURNING garment_set_key
    `;
    if (!Array.isArray(rows) || rows.length === 0) {
      return { ok: false, message: NOT_FOUND };
    }
    return { ok: true, key, rating };
  } catch (e) {
    logServerError("saveOutfitRating", e);
    return { ok: false, message: "Could not save your rating. Try again." };
  }
}

/** Clear one rating by key, or every rating when `key` is omitted. */
export async function clearOutfitRatings(
  userId: string,
  key?: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  if (!userId) return { ok: false, message: "Missing user id." };
  try {
    const sql = requireSql();
    if (key === undefined) {
      await sql`DELETE FROM outfit_ratings WHERE user_id = ${userId}`;
    } else {
      await sql`
        DELETE FROM outfit_ratings
        WHERE user_id = ${userId}
          AND garment_set_key = ${key}
      `;
    }
    return { ok: true };
  } catch (e) {
    logServerError("clearOutfitRatings", e);
    return { ok: false, message: "Could not clear ratings. Try again." };
  }
}

export type RatedPiece = {
  id: string;
  name: string;
  imageUrl: string | null;
};

export type SettingsOutfitRating = OutfitRatingEntry & {
  /** The set's pieces still in the Closet, in stored order. */
  pieces: RatedPiece[];
  /** How many of the set's pieces were deleted since it was rated. */
  removedCount: number;
};

const pieceRowSchema = z.object({
  id: z.string().uuid(),
  name: z.string().nullable(),
  category: z.string(),
  image_url: z.string().nullable(),
  media_asset_id: z.string().uuid().nullable(),
});

/**
 * Settings → Outfit ratings: each rating with its pieces' names and photos.
 * `null` when it could not be read, so Settings can say so instead of
 * claiming there are none.
 */
export async function loadOutfitRatingsForSettings(
  userId: string,
): Promise<SettingsOutfitRating[] | null> {
  const sql = getSql();
  if (!sql || !userId) return [];
  try {
    const ratings = await loadOutfitRatings(userId);
    const allIds = [...new Set(ratings.flatMap((r) => r.garmentIds))];
    const byId = new Map<string, RatedPiece>();
    if (allIds.length > 0) {
      const rows = await sql`
        SELECT id::text AS id, name, category::text AS category, image_url,
          media_asset_id::text AS media_asset_id
        FROM garments
        WHERE user_id = ${userId}
          AND id = ANY(${allIds}::uuid[])
      `;
      for (const row of z.array(pieceRowSchema).parse(rows)) {
        byId.set(row.id.toLowerCase(), {
          id: row.id,
          name: row.name?.trim() || row.category,
          imageUrl: row.media_asset_id
            ? mediaAssetDisplayPath(row.media_asset_id)
            : row.image_url || null,
        });
      }
    }
    return ratings.map((r) => {
      const pieces = r.garmentIds.flatMap((id) => {
        const piece = byId.get(id);
        return piece ? [piece] : [];
      });
      return {
        ...r,
        pieces,
        removedCount: r.garmentIds.length - pieces.length,
      };
    });
  } catch (e) {
    logServerError("loadOutfitRatingsForSettings", e);
    return null;
  }
}
