import { describe, expect, it } from "vitest";

import {
  buildRatingSteer,
  isDislikedSet,
  likeScore,
  rankByLikes,
  ratingPromptBlock,
} from "@/lib/outfits/rating-steer";

const available = ["t1", "t2", "b1", "b2", "s1"].map((id) => ({ id }));
const names: Record<string, string> = {
  t1: "Polo",
  t2: "Tee",
  b1: "Jeans",
  b2: "Chinos",
  s1: "Sneakers",
};
const nameOf = (id: string) => names[id] ?? "Untitled";

describe("buildRatingSteer", () => {
  it("is empty without ratings", () => {
    const steer = buildRatingSteer([], available);
    expect(isDislikedSet(["t1", "b1", "s1"], steer)).toBe(false);
    expect(likeScore(["t1", "b1", "s1"], steer)).toBe(0);
    expect(ratingPromptBlock(steer, nameOf)).toBe("");
  });

  it("matches a disliked set exactly, in any order, but not a subset or superset", () => {
    const steer = buildRatingSteer(
      [{ garmentIds: ["t1", "b1", "s1"], rating: "dislike" }],
      available,
    );
    expect(isDislikedSet(["s1", "t1", "b1"], steer)).toBe(true);
    expect(isDislikedSet(["t1", "b1"], steer)).toBe(false);
    expect(isDislikedSet(["t1", "b1", "s1", "t2"], steer)).toBe(false);
    expect(isDislikedSet(["t2", "b1", "s1"], steer)).toBe(false);
  });

  it("keeps every dislike for the check, but only rebuildable ones in the prompt", () => {
    const steer = buildRatingSteer(
      [
        { garmentIds: ["t1", "b1", "s1"], rating: "dislike" },
        { garmentIds: ["gone", "b1", "s1"], rating: "dislike" },
      ],
      available,
    );
    expect(isDislikedSet(["gone", "b1", "s1"], steer)).toBe(true);
    expect(steer.disliked).toEqual([["b1", "s1", "t1"]]);
  });

  it("scores liked pieces and, more, liked pairings", () => {
    const steer = buildRatingSteer(
      [{ garmentIds: ["t1", "b1", "s1"], rating: "like" }],
      available,
    );
    // Shares one piece (s1) and no pairing.
    expect(likeScore(["t2", "b2", "s1"], steer)).toBe(1);
    // Shares two pieces and their pairing (b1+s1).
    expect(likeScore(["t2", "b1", "s1"], steer)).toBe(2 + 2);
    // The liked set itself: three pieces, three pairings.
    expect(likeScore(["t1", "b1", "s1"], steer)).toBe(3 + 6);
  });

  it("leaves out liked pieces the planner cannot use", () => {
    const steer = buildRatingSteer(
      [{ garmentIds: ["t1", "b1", "s1"], rating: "like" }],
      [{ id: "t1" }, { id: "b1" }],
    );
    expect(steer.liked).toEqual([]);
    expect([...steer.pieceWeight.keys()].sort()).toEqual(["b1", "t1"]);
    expect([...steer.pairWeight.keys()]).toEqual(["b1|t1"]);
  });
});

describe("rankByLikes", () => {
  it("puts looks closest to liked outfits first, keeping ties in order", () => {
    const steer = buildRatingSteer(
      [{ garmentIds: ["t1", "b1", "s1"], rating: "like" }],
      available,
    );
    const looks = [
      { name: "far", ids: ["t2", "b2", "s1"] },
      { name: "close", ids: ["t1", "b1", "s1"] },
      { name: "far-too", ids: ["t2", "b2", "s1"] },
    ];
    expect(rankByLikes(looks, (l) => l.ids, steer).map((l) => l.name)).toEqual(
      ["close", "far", "far-too"],
    );
  });
});

describe("ratingPromptBlock", () => {
  it("names disliked outfits, liked outfits, pieces, and pairings", () => {
    const steer = buildRatingSteer(
      [
        { garmentIds: ["t1", "b1", "s1"], rating: "like" },
        { garmentIds: ["t2", "b2", "s1"], rating: "dislike" },
      ],
      available,
    );
    const block = ratingPromptBlock(steer, nameOf);
    expect(block).toContain("never suggest any of these exact outfits");
    expect(block).toContain("- Chinos, Sneakers, Tee");
    expect(block).toContain("lean toward these pieces and pairings");
    expect(block).toContain("- Jeans, Sneakers, Polo");
    expect(block).toMatch(/Pieces from liked outfits.*Polo/);
    expect(block).toMatch(/Pairings from liked outfits.*Jeans \+ Sneakers/);
  });
});
