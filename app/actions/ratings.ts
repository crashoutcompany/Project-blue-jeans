"use server";

import { z } from "zod";

import { assertAdmittedForServerAction } from "@/lib/auth/admitted";
import { clearOutfitRatings } from "@/lib/outfits/outfit-ratings";

/** Keys are garment set keys: comma-joined lowercase uuids. */
const ratingKeySchema = z
  .string()
  .min(1)
  .max(12 * 37)
  .regex(/^[0-9a-f-]+(,[0-9a-f-]+)*$/);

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
