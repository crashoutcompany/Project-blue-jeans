import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth/admitted", () => ({
  assertAdmittedForServerAction: vi.fn(),
}));

vi.mock("@/lib/outfits/outfit-ratings", () => ({
  clearOutfitRatings: vi.fn(),
}));

import {
  admitted,
  NOT_ADMITTED_MESSAGE,
  notAdmitted,
} from "@/tests/helpers/admission";
import { assertAdmittedForServerAction } from "@/lib/auth/admitted";
import { clearOutfitRatings } from "@/lib/outfits/outfit-ratings";
import {
  clearAllOutfitRatings,
  clearOutfitRating,
} from "@/app/actions/ratings";

const gate = vi.mocked(assertAdmittedForServerAction);
const clear = vi.mocked(clearOutfitRatings);

const A = "f47ac10b-58cc-4372-a567-0e02b2c3d479";
const B = "b47ac10b-58cc-4372-a567-0e02b2c3d479";

describe("Settings rating actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    gate.mockResolvedValue(admitted("session-user"));
  });

  it("refuses when not admitted", async () => {
    gate.mockResolvedValue(notAdmitted);
    expect(await clearOutfitRating(`${A},${B}`)).toEqual({
      ok: false,
      message: NOT_ADMITTED_MESSAGE,
    });
    expect(await clearAllOutfitRatings()).toEqual({
      ok: false,
      message: NOT_ADMITTED_MESSAGE,
    });
    expect(clear).not.toHaveBeenCalled();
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
