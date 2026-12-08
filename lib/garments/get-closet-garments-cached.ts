import { cacheTag } from "next/cache";

import {
  CLOSET_GARMENTS_TAG,
  closetGarmentsTag,
} from "@/lib/garments/closet-garments-cache-tag";
import { getSql } from "@/lib/db";
import { garmentRowToCardData, type GarmentRow } from "@/lib/garments/map-row";
import type { ClothingCardData } from "@/lib/garments/types";

export { CLOSET_GARMENTS_TAG, closetGarmentsTag };

/**
 * Cached garment rows for one Wearer account.
 * Invalidate after writes with `revalidateTag(closetGarmentsTag(userId), ...)`.
 */
export async function getAllGarmentRowsCached(
  userId: string,
): Promise<GarmentRow[]> {
  "use cache";
  cacheTag(closetGarmentsTag(userId));

  const sql = getSql();
  if (!sql || !userId) return [];

  try {
    const rows = await sql`
      SELECT
        id,
        image_url,
        uploadthing_key,
        media_asset_id,
        category::text AS category,
        color,
        is_favorite,
        name,
        notes,
        description,
        retired_at,
        -- Read through jsonb so a database that has not had
        -- 2026-12-08-garment-suggestion-flags.sql yet still loads the closet
        -- (both flags read as off) instead of failing on a missing column.
        to_jsonb(garments) ->> 'never_suggest_at' AS never_suggest_at,
        to_jsonb(garments) ->> 'retire_marked_at' AS retire_marked_at
      FROM garments
      WHERE user_id = ${userId}
      ORDER BY created_at DESC
    `;

    return rows as GarmentRow[];
  } catch (e) {
    // Rethrow: a `[]` returned here would be cached as an empty closet.
    console.error(
      "[garments] getAllGarmentRowsCached failed — is db/schema.sql applied to this Neon branch?",
      e,
    );
    throw e;
  }
}

/**
 * Cached closet list for Cache Components, retired pieces included (each card
 * carries `retired`). Closet shows both; use
 * {@link getActiveClosetGarmentsCached} anywhere retired pieces stay hidden.
 */
export async function getClosetGarmentsCached(
  userId: string,
): Promise<ClothingCardData[]> {
  const rows = await getAllGarmentRowsCached(userId);
  return rows.map(garmentRowToCardData);
}

/** Active (not retired) closet pieces, e.g. Generator Include / Avoid chips. */
export async function getActiveClosetGarmentsCached(
  userId: string,
): Promise<ClothingCardData[]> {
  const garments = await getClosetGarmentsCached(userId);
  return garments.filter((g) => !g.retired);
}
