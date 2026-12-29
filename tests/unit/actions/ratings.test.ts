import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth/admitted", () => ({
  assertAdmittedForServerAction: vi.fn(),
}));

vi.mock("@/lib/outfits/outfit-ratings", () => ({
  saveOutfitRating: vi.fn(),
  clearOutfitRatings: vi.fn(),
  loadOutfitRatings: vi.fn(),
}));

import {
  admitted,
  NOT_ADMITTED_MESSAGE,
  notAdmitted,
} from "@/tests/helpers/admission";
import { assertAdmittedForServerAction } from "@/lib/auth/admitted";
import {
  clearOutfitRatings,
  loadOutfitRatings,
  saveOutfitRating,
} from "@/lib/outfits/outfit-ratings";
import {
  clearAllOutfitRatings,
  clearOutfitRating,
  listMyOutfitRatings,
  rateOutfit,
} from "@/app/actions/ratings";

const gate = vi.mocked(assertAdmittedForServerAction);
const save = vi.mocked(saveOutfitRating);
const clear = vi.mocked(clearOutfitRatings);
const load = vi.mocked(loadOutfitRatings);

const A = "f47ac10b-58cc-4372-a567-0e02b2c3d479";
const B = "b47ac10b-58cc-4372-a567-0e02b2c3d479";

describe("rating actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    gate.mockResolvedValue(admitted("session-user"));
  });

  it("rates for the signed-in user only", async () => {
    save.mockResolvedValue({ ok: true, key: `${A},${B}`, rating: "like" });
    const res = await rateOutfit([A, B], "like");
    expect(res.ok).toBe(true);
    expect(save).toHaveBeenCalledWith("session-user", [A, B], "like");
  });

  it("passes null through to clear a rating", async () => {
    save.mockResolvedValue({ ok: true, key: `${A},${B}`, rating: null });
    await rateOutfit([A, B], null);
    expect(save).toHaveBeenCalledWith("session-user", [A, B], null);
  });

  it("rejects an unknown rating", async () => {
    const res = await rateOutfit([A], "meh" as never);
    expect(res.ok).toBe(false);
    expect(save).not.toHaveBeenCalled();
  });

  it("refuses when not admitted", async () => {
    gate.mockResolvedValue(notAdmitted);
    expect(await rateOutfit([A], "like")).toEqual({
      ok: false,
      message: NOT_ADMITTED_MESSAGE,
    });
    expect(await listMyOutfitRatings()).toEqual({
      ok: false,
      message: NOT_ADMITTED_MESSAGE,
    });
    expect(await clearAllOutfitRatings()).toEqual({
      ok: false,
      message: NOT_ADMITTED_MESSAGE,
    });
    expect(save).not.toHaveBeenCalled();
    expect(clear).not.toHaveBeenCalled();
    expect(load).not.toHaveBeenCalled();
  });

  it("lists the session user's ratings as key and rating", async () => {
    load.mockResolvedValue([
      {
        key: `${A},${B}`,
        garmentIds: [A, B],
        rating: "dislike",
        updatedAt: "2026-12-01T10:00:00.000Z",
      },
    ]);
    expect(await listMyOutfitRatings()).toEqual({
      ok: true,
      ratings: [{ key: `${A},${B}`, rating: "dislike" }],
    });
    expect(load).toHaveBeenCalledWith("session-user");
  });

  it("clears one rating or all of them for the session user", async () => {
    clear.mockResolvedValue({ ok: true });
    await clearOutfitRating(`${A},${B}`);
    expect(clear).toHaveBeenCalledWith("session-user", `${A},${B}`);
    await clearAllOutfitRatings();
    expect(clear).toHaveBeenLastCalledWith("session-user");
  });

  it("rejects a malformed key", async () => {
    const res = await clearOutfitRating("x'; DROP TABLE");
    expect(res.ok).toBe(false);
    expect(clear).not.toHaveBeenCalled();
  });
});
