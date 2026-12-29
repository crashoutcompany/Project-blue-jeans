import { connection, NextResponse } from "next/server";
import { z } from "zod";

import { assertAdmittedSession } from "@/lib/auth/admitted";
import { outfitRatingSchema } from "@/lib/outfits/outfit-rating";
import {
  loadOutfitRatings,
  saveOutfitRating,
} from "@/lib/outfits/outfit-ratings";
import { logServerError } from "@/lib/server/safe-client-error";

/**
 * The signed-in Wearer's outfit ratings for the thumbs on every surface.
 * A route handler, not a Server Action: the shell reads this on mount, and an
 * action fired during hydration is applied by the router as a page update.
 * The user always comes from the session, never from the request.
 */
export async function GET() {
  await connection();
  const gate = await assertAdmittedSession();
  if (!gate.ok) {
    return NextResponse.json(
      { ok: false as const, message: gate.message },
      { status: gate.status },
    );
  }
  try {
    const ratings = await loadOutfitRatings(gate.userId);
    return NextResponse.json(
      {
        ok: true as const,
        ratings: ratings.map((r) => ({ key: r.key, rating: r.rating })),
      },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (e) {
    logServerError("GET /api/outfit-ratings", e);
    return NextResponse.json(
      { ok: false as const, message: "Could not load your ratings." },
      { status: 500 },
    );
  }
}

const putSchema = z.object({
  garmentIds: z.array(z.string()).min(1).max(12),
  /** The state to store, not a toggle; `null` clears. */
  rating: outfitRatingSchema.nullable(),
});

/** Thumbs up / down (or clear) one outfit for the signed-in Wearer. */
export async function PUT(request: Request) {
  await connection();
  const gate = await assertAdmittedSession();
  if (!gate.ok) {
    return NextResponse.json(
      { ok: false as const, message: gate.message },
      { status: gate.status },
    );
  }
  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false as const, message: "Invalid request body." },
      { status: 400 },
    );
  }
  const parsed = putSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false as const, message: "Invalid rating." },
      { status: 400 },
    );
  }
  const result = await saveOutfitRating(
    gate.userId,
    parsed.data.garmentIds,
    parsed.data.rating,
  );
  return NextResponse.json(result, {
    status: result.ok ? 200 : result.message.includes("not found") ? 404 : 500,
  });
}
