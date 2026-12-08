import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/garments/get-closet-garments-cached", () => ({
  getClosetGarmentsCached: vi.fn(),
}));
vi.mock("@/lib/garments/wear-counts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/garments/wear-counts")>()),
  loadGarmentWearCounts: vi.fn(),
}));
vi.mock("@/lib/outfits/recent-wears", () => ({
  loadConfirmedWearsSince: vi.fn(),
}));

import { getClosetGarmentsCached } from "@/lib/garments/get-closet-garments-cached";
import { loadGarmentWearCounts } from "@/lib/garments/wear-counts";
import { loadTrySomethingNew } from "@/lib/outfits/load-try-something-new";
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
