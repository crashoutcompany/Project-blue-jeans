import { describe, expect, it } from "vitest";

import {
  nextOutfitRating,
  ratingKeyForGarments,
} from "@/lib/outfits/outfit-rating";

const A = "f47ac10b-58cc-4372-a567-0e02b2c3d479";
const B = "b47ac10b-58cc-4372-a567-0e02b2c3d479";
const C = "c47ac10b-58cc-4372-a567-0e02b2c3d479";

describe("ratingKeyForGarments", () => {
  it("gives the same key for the same set of pieces in any order", () => {
    expect(ratingKeyForGarments([A, B, C])).toBe(ratingKeyForGarments([C, A, B]));
  });

  it("ignores case and repeated ids", () => {
    expect(ratingKeyForGarments([A.toUpperCase(), B, B])).toBe(
      ratingKeyForGarments([B, A]),
    );
  });

  it("tells different sets apart, even when they share pieces", () => {
    expect(ratingKeyForGarments([A, B])).not.toBe(
      ratingKeyForGarments([A, B, C]),
    );
  });

  it("is empty when there are no pieces", () => {
    expect(ratingKeyForGarments([])).toBe("");
    expect(ratingKeyForGarments(undefined)).toBe("");
  });
});

describe("nextOutfitRating", () => {
  it("sets a rating from none", () => {
    expect(nextOutfitRating(null, "like")).toBe("like");
    expect(nextOutfitRating(null, "dislike")).toBe("dislike");
  });

  it("switches when the other thumb is tapped", () => {
    expect(nextOutfitRating("like", "dislike")).toBe("dislike");
    expect(nextOutfitRating("dislike", "like")).toBe("like");
  });

  it("clears when the active thumb is tapped again", () => {
    expect(nextOutfitRating("like", "like")).toBeNull();
    expect(nextOutfitRating("dislike", "dislike")).toBeNull();
  });
});
