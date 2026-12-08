import { describe, expect, it } from "vitest";

import type {
  ClothingCardData,
  GarmentCategoryDb,
} from "@/lib/garments/types";
import {
  countLookSlots,
  lookStackError,
} from "@/lib/outfits/look-composition";
import { buildTryNewCombos } from "@/lib/outfits/try-something-new";

function piece(
  id: string,
  category: GarmentCategoryDb,
  wearCount = 0,
  extra: Partial<ClothingCardData> = {},
): ClothingCardData {
  return { id, name: id, category, wearCount, ...extra };
}

/** Newest first, like the Closet query. */
const closet = [
  piece("t1", "tops", 9),
  piece("t2", "tops", 0),
  piece("t3", "tops", 4),
  piece("t4", "tops", 1),
  piece("t5", "tops", 7),
  piece("b1", "bottoms", 8),
  piece("b2", "bottoms", 6),
  piece("s1", "shoes", 10),
  piece("o1", "outerwear", 2),
  piece("a1", "accessories", 3),
];

const anchors = (garments: ClothingCardData[], worn: string[][] = []) =>
  buildTryNewCombos(garments, worn).map((c) => c.anchorId);

const idsUsed = (garments: ClothingCardData[]) =>
  buildTryNewCombos(garments).flatMap((c) => c.garments.map((g) => g.id));

describe("buildTryNewCombos", () => {
  it("builds five looks around the lowest-wear pieces", () => {
    expect(anchors(closet)).toEqual(["t2", "t4", "o1", "a1", "t3"]);
  });

  it("changes when wear counts change", () => {
    const worn = closet.map((g) =>
      g.id === "t2" ? { ...g, wearCount: 20 } : g,
    );

    expect(anchors(worn)).toEqual(["t4", "o1", "a1", "t3", "b2"]);
  });

  it("completes every look within the outfit stack rules", () => {
    const categoryById = new Map(closet.map((g) => [g.id, g.category]));

    for (const combo of buildTryNewCombos(closet)) {
      const ids = combo.garments.map((g) => g.id);
      expect(ids[0]).toBe(combo.anchorId);
      expect(new Set(ids).size).toBe(ids.length);
      expect(lookStackError(countLookSlots(ids, categoryById))).toBeNull();
    }
  });

  it("spreads partners across the batch, most worn first", () => {
    const bottoms = buildTryNewCombos(closet).map(
      (c) => c.garments.find((g) => g.category === "bottoms")?.id,
    );

    expect(bottoms.slice(0, 4)).toEqual(["b1", "b2", "b1", "b2"]);
  });

  it("breaks wear ties toward the piece longest in the closet", () => {
    const untouched = closet.map((g) => ({ ...g, wearCount: 0 }));

    expect(anchors(untouched)[0]).toBe("a1");
  });

  it("never offers a garment set already worn", () => {
    const first = buildTryNewCombos(closet)[0]!;
    const wornIds = first.garments.map((g) => g.id);

    const sets = buildTryNewCombos(closet, [wornIds]).map((c) =>
      c.garments
        .map((g) => g.id)
        .sort()
        .join(),
    );

    expect(sets).not.toContain([...wornIds].sort().join());
    expect(sets).toHaveLength(5);
  });

  it.each([
    ["never suggest", { neverSuggest: true }],
    ["marked for retirement", { markedForRetirement: true }],
    ["retired", { retired: true }],
  ])("leaves out a piece that is %s, as anchor and partner", (_, flag) => {
    const flagged = closet.map((g) =>
      g.id === "t2" || g.id === "b1" ? { ...g, ...flag } : g,
    );

    expect(idsUsed(flagged)).not.toContain("t2");
    expect(idsUsed(flagged)).not.toContain("b1");
    expect(idsUsed(flagged).length).toBeGreaterThan(0);
  });

  it.each(["tops", "bottoms", "shoes"] as const)(
    "is empty without any %s",
    (category) => {
      expect(
        buildTryNewCombos(closet.filter((g) => g.category !== category)),
      ).toEqual([]);
    },
  );

  it("is empty when fewer than three different looks fit", () => {
    expect(
      buildTryNewCombos([
        piece("t1", "tops"),
        piece("t2", "tops"),
        piece("b1", "bottoms"),
        piece("s1", "shoes"),
      ]),
    ).toEqual([]);
  });

  it("suggests exactly three when that is all there is", () => {
    expect(
      buildTryNewCombos([
        piece("t1", "tops"),
        piece("t2", "tops"),
        piece("t3", "tops"),
        piece("b1", "bottoms"),
        piece("s1", "shoes"),
      ]),
    ).toHaveLength(3);
  });
});
