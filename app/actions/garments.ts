"use server";

import { revalidateTag, updateTag } from "next/cache";
import { z } from "zod";

import { assertAdmittedForServerAction } from "@/lib/auth/admitted";
import { closetGarmentsTag } from "@/lib/garments/closet-garments-cache-tag";
import { requireSql } from "@/lib/db";
import type { GarmentSuggestionFlag } from "@/lib/garments/types";
import { safeClientMessage } from "@/lib/server/safe-client-error";

function revalidateClosetGarmentsCache(userId: string) {
  try {
    const tag = closetGarmentsTag(userId);
    updateTag(tag);
    revalidateTag(tag, "max");
  } catch (e) {
    console.error("[garments] revalidateClosetGarmentsCache failed", e);
  }
}

export type ToggleFavoriteResult =
  | { ok: true }
  | { ok: false; message: string };

export async function toggleGarmentFavorite(
  id: string,
): Promise<ToggleFavoriteResult> {
  const gate = await assertAdmittedForServerAction();
  if (!gate.ok) return { ok: false, message: gate.message };
  // A non-uuid would otherwise reach Postgres and come back as a generic
  // "could not update" rather than a clear rejection.
  const idParse = z.string().uuid().safeParse(id);
  if (!idParse.success) {
    return { ok: false, message: "Invalid garment id." };
  }
  try {
    const sql = requireSql();
    const rows = await sql`
      UPDATE garments
      SET
        is_favorite = NOT is_favorite,
        updated_at = now()
      WHERE id = ${idParse.data}::uuid
        AND user_id = ${gate.userId}
      RETURNING id
    `;
    // Without checking the result an unknown or non-owned id reported success,
    // leaving the optimistic UI showing a favorite that was never stored.
    if (!Array.isArray(rows) || rows.length === 0) {
      return { ok: false, message: "That piece was not found." };
    }
    revalidateClosetGarmentsCache(gate.userId);
    return { ok: true };
  } catch (e) {
    return {
      ok: false,
      message: safeClientMessage(
        "toggleGarmentFavorite",
        e,
        "Could not update that favorite. Try again in a moment.",
      ),
    };
  }
}

export type SetGarmentRetiredResult =
  | { ok: true }
  | { ok: false; message: string };

/**
 * Retire (hide) or unhide a closet piece. Retiring is not deleting: the row,
 * photo, and past Outfits stay, and the piece moves to Closet → Retired. It
 * drops out of the active Closet, AI planning, and shopping gaps until
 * unhidden.
 */
export async function setGarmentRetired(
  id: string,
  retired: boolean,
): Promise<SetGarmentRetiredResult> {
  const gate = await assertAdmittedForServerAction();
  if (!gate.ok) return { ok: false, message: gate.message };
  const idParse = z.string().uuid().safeParse(id);
  if (!idParse.success) {
    return { ok: false, message: "Invalid garment id." };
  }
  if (typeof retired !== "boolean") {
    return { ok: false, message: "Invalid request." };
  }
  try {
    const sql = requireSql();
    const rows = await sql`
      UPDATE garments
      SET
        retired_at = CASE
          WHEN ${retired} THEN coalesce(retired_at, now())
          ELSE NULL
        END,
        updated_at = now()
      WHERE id = ${idParse.data}::uuid
        AND user_id = ${gate.userId}
      RETURNING id
    `;
    if (!Array.isArray(rows) || rows.length === 0) {
      return { ok: false, message: "That piece was not found." };
    }
    revalidateClosetGarmentsCache(gate.userId);
    return { ok: true };
  } catch (e) {
    return {
      ok: false,
      message: safeClientMessage(
        "setGarmentRetired",
        e,
        retired
          ? "Could not retire that piece. Try again in a moment."
          : "Could not unhide that piece. Try again in a moment.",
      ),
    };
  }
}

export type SetGarmentSuggestionFlagResult =
  | { ok: true }
  | { ok: false; message: string };

const suggestionFlagSchema = z.enum([
  "neverSuggest",
  "markedForRetirement",
]) satisfies z.ZodType<GarmentSuggestionFlag>;

/**
 * Set or undo "Never suggest this" / "Mark for retirement". Neither hides or
 * deletes the piece; both only keep it out of Try something new.
 */
export async function setGarmentSuggestionFlag(
  id: string,
  flag: GarmentSuggestionFlag,
  on: boolean,
): Promise<SetGarmentSuggestionFlagResult> {
  const gate = await assertAdmittedForServerAction();
  if (!gate.ok) return { ok: false, message: gate.message };
  const idParse = z.string().uuid().safeParse(id);
  if (!idParse.success) {
    return { ok: false, message: "Invalid garment id." };
  }
  const flagParse = suggestionFlagSchema.safeParse(flag);
  if (!flagParse.success || typeof on !== "boolean") {
    return { ok: false, message: "Invalid request." };
  }
  try {
    const sql = requireSql();
    // Column names cannot be query parameters, hence one statement per flag.
    const rows =
      flagParse.data === "neverSuggest"
        ? await sql`
            UPDATE garments
            SET
              never_suggest_at = CASE
                WHEN ${on} THEN coalesce(never_suggest_at, now())
                ELSE NULL
              END,
              updated_at = now()
            WHERE id = ${idParse.data}::uuid
              AND user_id = ${gate.userId}
            RETURNING id
          `
        : await sql`
            UPDATE garments
            SET
              retire_marked_at = CASE
                WHEN ${on} THEN coalesce(retire_marked_at, now())
                ELSE NULL
              END,
              updated_at = now()
            WHERE id = ${idParse.data}::uuid
              AND user_id = ${gate.userId}
            RETURNING id
          `;
    if (!Array.isArray(rows) || rows.length === 0) {
      return { ok: false, message: "That piece was not found." };
    }
    revalidateClosetGarmentsCache(gate.userId);
    return { ok: true };
  } catch (e) {
    return {
      ok: false,
      message: safeClientMessage(
        "setGarmentSuggestionFlag",
        e,
        "Could not save that. Try again in a moment.",
      ),
    };
  }
}
