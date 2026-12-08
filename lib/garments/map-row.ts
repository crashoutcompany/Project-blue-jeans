import {
  GARMENT_HEX_COLOR,
  isGarmentCategoryDb,
  type ClothingCardData,
} from "@/lib/garments/types";
import { mediaAssetDisplayPath } from "@/lib/media/display";

export type GarmentRow = {
  id: string;
  image_url: string;
  uploadthing_key: string | null;
  media_asset_id: string | null;
  category: string;
  color: string | null;
  is_favorite: boolean;
  name: string | null;
  notes: string | null;
  description: string | null;
  /** Set when the piece is retired (hidden); absent on queries that skip it. */
  retired_at?: string | Date | null;
  /** Suggestion flags; set = on. Absent on queries that skip them. */
  never_suggest_at?: string | Date | null;
  retire_marked_at?: string | Date | null;
};

export function garmentRowToCardData(row: GarmentRow): ClothingCardData {
  const rawColor = row.color?.trim() || null;
  const isHex = rawColor ? GARMENT_HEX_COLOR.test(rawColor) : false;
  const colorHex = isHex && rawColor ? rawColor : "#e8e8e6";
  const category = isGarmentCategoryDb(row.category) ? row.category : "tops";

  return {
    id: row.id,
    name: row.name?.trim() || "Untitled",
    category,
    imageUrl: row.media_asset_id
      ? mediaAssetDisplayPath(row.media_asset_id)
      : row.image_url,
    isFavorite: row.is_favorite,
    color: rawColor,
    colorHex,
    colorLabel: isHex ? undefined : (rawColor ?? undefined),
    imageHint: "archive",
    description: row.description?.trim() || null,
    notes: row.notes?.trim() || null,
    retired: row.retired_at != null,
    neverSuggest: row.never_suggest_at != null,
    markedForRetirement: row.retire_marked_at != null,
  };
}
