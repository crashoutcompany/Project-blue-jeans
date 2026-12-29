import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/ai/lookbook/step1-retry", () => ({
  runStep1PlanWithRetry: vi.fn(),
}));

import { runStep1PlanWithRetry } from "@/lib/ai/lookbook/step1-retry";
import type { CatalogGarment } from "@/lib/ai/lookbook/catalog";
import { categoryByIdFromCatalog } from "@/lib/outfits/look-composition";
import type { RatedSet } from "@/lib/outfits/rating-steer";
import { planWeeklyDay } from "@/lib/workflows/weekly-plan-day";

const step1 = vi.mocked(runStep1PlanWithRetry);

function g(id: string, category: string, name: string): CatalogGarment {
  return { id, category, name, color: null, notes: null, description: null };
}

const closet = [
  g("t1", "tops", "Polo"),
  g("t2", "tops", "Tee"),
  g("b1", "bottoms", "Jeans"),
  g("b2", "bottoms", "Chinos"),
  g("s1", "shoes", "Sneakers"),
];
const categoryById = categoryByIdFromCatalog(closet);
const style = {
  apiKey: "k",
  climate: "Temperate",
  context: "Everyday week",
  narrative: "",
  location: "New York, NY",
};
const monday = { iso: "2026-08-10", sortOrder: 1, weekday: "Monday" };

function planOf(garmentIds: string[]) {
  return {
    curatorNote: "",
    looks: [{ title: "Look", description: "", tags: [], garmentIds }],
  };
}

function plan(ratings: RatedSet[]) {
  return planWeeklyDay(
    style,
    monday,
    closet,
    categoryById,
    new Set(),
    [],
    undefined,
    ratings,
  );
}

describe("planWeeklyDay ratings", () => {
  beforeEach(() => step1.mockReset());

  it("tells the model what was liked and disliked", async () => {
    step1.mockResolvedValue(planOf(["t2", "b1", "s1"]));
    const result = await plan([
      { garmentIds: ["t1", "b1", "s1"], rating: "like" },
      { garmentIds: ["t2", "b2", "s1"], rating: "dislike" },
    ]);
    expect(result.status).toBe("planned");
    const guidance = step1.mock.calls[0]![0].ratingGuidance ?? "";
    expect(guidance).toContain("- Chinos, Sneakers, Tee");
    expect(guidance).toMatch(/Pairings from liked outfits.*Jeans \+ Sneakers/);
  });

  it("asks again when the model picks a disliked outfit", async () => {
    step1
      .mockResolvedValueOnce(planOf(["s1", "b2", "t2"]))
      .mockResolvedValueOnce(planOf(["t1", "b2", "s1"]));
    const result = await plan([
      { garmentIds: ["t2", "b2", "s1"], rating: "dislike" },
    ]);
    expect(step1).toHaveBeenCalledTimes(2);
    expect(step1.mock.calls[1]![0].narrative).toMatch(/disliked/);
    expect(result.status).toBe("planned");
    if (result.status === "planned") {
      expect(result.look.garmentIds).toEqual(["t1", "b2", "s1"]);
    }
  });

  it("never keeps a disliked outfit: the day fails instead", async () => {
    step1.mockResolvedValue(planOf(["t2", "b2", "s1"]));
    const result = await plan([
      { garmentIds: ["t2", "b2", "s1"], rating: "dislike" },
    ]);
    expect(step1).toHaveBeenCalledTimes(3);
    expect(result.status).toBe("failed");
    if (result.status === "failed") {
      expect(result.message).toMatch(/^Couldn't plan Monday\. .*disliked/);
    }
  });

  it("does not block a look that only shares pieces with a dislike", async () => {
    step1.mockResolvedValue(planOf(["t2", "b2", "s1"]));
    const result = await plan([
      { garmentIds: ["t2", "b2", "s1", "t1"], rating: "dislike" },
    ]);
    expect(step1).toHaveBeenCalledTimes(1);
    expect(result.status).toBe("planned");
  });
});
