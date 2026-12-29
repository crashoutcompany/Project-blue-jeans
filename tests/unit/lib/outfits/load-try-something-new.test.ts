import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/garments/get-closet-garments-cached", () => ({
  getClosetGarmentsCached: vi.fn(),
}));
vi.mock("@/lib/garments/wear-counts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/garments/wear-counts")>()),
  loadGarmentWearCounts: vi.fn(),
}));
vi.mock("@/lib/outfits/outfit-ratings", () => ({
  loadOutfitRatingsForPlanning: vi.fn(),
}));
vi.mock("@/lib/outfits/recent-wears", () => ({
  loadConfirmedWearsSince: vi.fn(),
}));

import { getClosetGarmentsCached } from "@/lib/garments/get-closet-garments-cached";
import { loadGarmentWearCounts } from "@/lib/garments/wear-counts";
import { loadTrySomethingNew } from "@/lib/outfits/load-try-something-new";
import { loadOutfitRatingsForPlanning } from "@/lib/outfits/outfit-ratings";
import { loadConfirmedWearsSince } from "@/lib/outfits/recent-wears";

const closet = vi.mocked(getClosetGarmentsCached);

describe("loadTrySomethingNew", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    closet.mockResolvedValue([
      { id: "t1", name: "t1", category: "tops" },
      { id: "t2", name: "t2", category: "tops" },
      { id: "t3", name: "t3", category: "tops" },
      { id: "b1", name: "b1", category: "bottoms" },
      { id: "s1", name: "s1", category: "shoes" },
    ]);
    vi.mocked(loadGarmentWearCounts).mockResolvedValue({ t3: 5 });
    vi.mocked(loadConfirmedWearsSince).mockResolvedValue([]);
    vi.mocked(loadOutfitRatingsForPlanning).mockResolvedValue([]);
  });

  it("never offers a set the Wearer disliked", async () => {
    const before = await loadTrySomethingNew("u1");
    const first = before![0]!.garments.map((g) => g.id);
    vi.mocked(loadOutfitRatingsForPlanning).mockResolvedValue([
      {
        key: [...first].sort().join(","),
        garmentIds: first,
        rating: "dislike",
        updatedAt: "2026-12-01T00:00:00.000Z",
      },
    ]);

    const after = await loadTrySomethingNew("u1");
    const keys = (after ?? []).map((c) =>
      c.garments.map((g) => g.id).sort().join(","),
    );
    expect(keys).not.toContain([...first].sort().join(","));
  });

  it("orders anchors by the Wearer's wear counts", async () => {
    const combos = await loadTrySomethingNew("u1");

    // Never-worn pieces lead; t2 is skipped because b1 already took its set.
    expect(combos?.map((c) => c.anchorId)).toEqual(["s1", "b1", "t1"]);
    // Counts reach the partners too: the one worn top completes the first look.
    expect(combos?.[0]?.garments.find((g) => g.id === "t3")?.wearCount).toBe(5);
  });

  it("returns null rather than an empty state when loading fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    closet.mockRejectedValue(new Error("db down"));

    await expect(loadTrySomethingNew("u1")).resolves.toBeNull();
  });
});
