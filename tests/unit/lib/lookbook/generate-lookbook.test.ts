import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/credentials/resolve", () => ({
  resolveGeminiApiKey: vi.fn(),
}));

vi.mock("@/lib/garments/load-catalog", () => ({
  loadGarmentCatalog: vi.fn(),
  loadGarmentsByIds: vi.fn(),
}));

vi.mock("@/lib/ai/lookbook/step1-retry", () => ({
  runStep1PlanWithRetry: vi.fn(),
}));

vi.mock("@/lib/ai/lookbook/step2-image", () => ({
  runHeroImageStep: vi.fn(),
}));

const { storeHeroImage } = vi.hoisted(() => ({ storeHeroImage: vi.fn() }));
vi.mock("@/lib/media/hero-assets", () => ({
  createHeroImageStore: () => storeHeroImage,
}));

vi.mock("@/lib/wearer/profile", () => ({
  getWearerPhoto: vi.fn(),
}));

vi.mock("@/lib/wearer/preferences", () => ({
  getWearerLocation: vi.fn(),
}));

vi.mock("@/lib/outfits/outfit-ratings", () => ({
  loadOutfitRatingsForPlanning: vi.fn(async () => []),
}));

vi.mock("@/lib/outfits/day-looks-in-range", () => ({
  loadOutfitsInRange: vi.fn(),
}));

vi.mock("@/lib/outfits/existing-outfit-heroes", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/outfits/existing-outfit-heroes")>();
  return {
    ...actual,
    findExistingOutfitHeroUrls: vi.fn(),
  };
});

import { resolveGeminiApiKey } from "@/lib/credentials/resolve";
import {
  loadGarmentCatalog,
  loadGarmentsByIds,
} from "@/lib/garments/load-catalog";
import { runStep1PlanWithRetry } from "@/lib/ai/lookbook/step1-retry";
import { runHeroImageStep } from "@/lib/ai/lookbook/step2-image";
import { getWearerPhoto } from "@/lib/wearer/profile";
import { getWearerLocation } from "@/lib/wearer/preferences";
import { loadOutfitsInRange } from "@/lib/outfits/day-looks-in-range";
import { findExistingOutfitHeroUrls } from "@/lib/outfits/existing-outfit-heroes";
import { garmentSetKey } from "@/lib/outfits/garment-set-key";
import { generateLookbook } from "@/lib/lookbook/generate-lookbook";
import { loadOutfitRatingsForPlanning } from "@/lib/outfits/outfit-ratings";

const resolveGemini = vi.mocked(resolveGeminiApiKey);
const loadCatalog = vi.mocked(loadGarmentCatalog);
const loadByIds = vi.mocked(loadGarmentsByIds);
const step1 = vi.mocked(runStep1PlanWithRetry);
const hero = vi.mocked(runHeroImageStep);
const wearerPhoto = vi.mocked(getWearerPhoto);
const wearerLocation = vi.mocked(getWearerLocation);
const outfitsInRange = vi.mocked(loadOutfitsInRange);
const existingHeroes = vi.mocked(findExistingOutfitHeroUrls);
const ratingsMock = vi.mocked(loadOutfitRatingsForPlanning);

const HERO_OK_PATH = "/api/media/0a8f3c1e-9b6d-4e2a-8c1f-3d5e7a9b1c2d";
const HERO_NEW_PATH = "/api/media/1b9f4d2e-8c7e-4f3b-9d2a-4e6f8b0c2d3e";

function generatedImage(tag: string) {
  return { mediaType: "image/png", bytes: new TextEncoder().encode(tag) };
}

const GID_A = "f47ac10b-58cc-4372-a567-0e02b2c3d479";
const GID_B = "b47ac10b-58cc-4372-a567-0e02b2c3d479";
const GID_C = "c47ac10b-58cc-4372-a567-0e02b2c3d479";
const GID_D = "d47ac10b-58cc-4372-a567-0e02b2c3d479";

function garment(
  id: string,
  name: string,
  category: "tops" | "bottoms" | "shoes",
) {
  return {
    id,
    name,
    category,
    color: null,
    notes: null,
    description: name,
  };
}

const closet = [
  garment(GID_A, "Tee", "tops"),
  garment(GID_B, "Jeans", "bottoms"),
  garment(GID_C, "Sneakers", "shoes"),
  garment(GID_D, "Oxford", "tops"),
];

const lookStackA = [GID_A, GID_B, GID_C];
const lookStackB = [GID_D, GID_B, GID_C];

describe("generateLookbook", () => {
  beforeEach(() => {
    resolveGemini.mockReset();
    loadCatalog.mockReset();
    loadByIds.mockReset();
    step1.mockReset();
    hero.mockReset();
    storeHeroImage.mockReset();
    wearerPhoto.mockReset();
    wearerLocation.mockReset();
    outfitsInRange.mockReset();
    existingHeroes.mockReset();
    existingHeroes.mockResolvedValue(new Map());
    wearerLocation.mockResolvedValue(null);
    outfitsInRange.mockResolvedValue([]);
    ratingsMock.mockReset();
    ratingsMock.mockResolvedValue([]);
  });

  function rating(garmentIds: string[], value: "like" | "dislike") {
    return {
      key: garmentSetKey(garmentIds),
      garmentIds,
      rating: value,
      updatedAt: "2026-12-01T00:00:00.000Z",
    };
  }

  function planWith(...stacks: string[][]) {
    return {
      looks: stacks.map((garmentIds, i) => ({
        title: `Look ${i}`,
        description: "d",
        tags: [],
        garmentIds,
      })),
      curatorNote: "note",
    };
  }

  it("drops options that are exactly a disliked outfit", async () => {
    resolveGemini.mockResolvedValue({ ok: true, apiKey: "gemini-key" });
    loadCatalog.mockResolvedValue(closet);
    ratingsMock.mockResolvedValue([rating([GID_C, GID_A, GID_B], "dislike")]);
    step1.mockResolvedValue(planWith(lookStackA, lookStackB));

    const res = await generateLookbook({
      userId: "u1",
      narrative: "x",
      skipHeroImage: true,
    });

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.looks.map((l) => l.garmentIds)).toEqual([lookStackB]);
      expect(res.looks[0]!.featured).toBe(true);
    }
    expect(step1).toHaveBeenCalledTimes(1);
    expect(step1.mock.calls[0]![0].ratingGuidance).toContain(
      "- Jeans, Sneakers, Tee",
    );
  });

  it("asks again when every option is disliked, and fails rather than show one", async () => {
    resolveGemini.mockResolvedValue({ ok: true, apiKey: "gemini-key" });
    loadCatalog.mockResolvedValue(closet);
    ratingsMock.mockResolvedValue([rating(lookStackA, "dislike")]);
    step1.mockResolvedValue(planWith(lookStackA));

    const res = await generateLookbook({
      userId: "u1",
      narrative: "x",
      skipHeroImage: true,
    });

    expect(step1).toHaveBeenCalledTimes(2);
    expect(step1.mock.calls[1]![0].narrative).toMatch(/disliked/);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.message).toMatch(/disliked/);
  });

  it("leads with the option closest to liked outfits", async () => {
    resolveGemini.mockResolvedValue({ ok: true, apiKey: "gemini-key" });
    loadCatalog.mockResolvedValue(closet);
    ratingsMock.mockResolvedValue([rating(lookStackB, "like")]);
    step1.mockResolvedValue(planWith(lookStackA, lookStackB));

    const res = await generateLookbook({
      userId: "u1",
      narrative: "x",
      skipHeroImage: true,
    });

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.looks.map((l) => l.garmentIds)).toEqual([
        lookStackB,
        lookStackA,
      ]);
      expect(res.looks[0]!.tags).toContain("Prime pick");
    }
    expect(step1.mock.calls[0]![0].ratingGuidance).toMatch(
      /Liked by the Wearer[\s\S]*- Jeans, Sneakers, Oxford/,
    );
  });

  it("returns error when Gemini credentials missing", async () => {
    resolveGemini.mockResolvedValue({
      ok: false,
      message: "Connect Google AI Studio in Settings before using this feature.",
    });
    const res = await generateLookbook({ userId: "u1", narrative: "x" });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.message).toContain("Google AI Studio");
  });

  it("returns error when closet empty", async () => {
    resolveGemini.mockResolvedValue({ ok: true, apiKey: "gemini-key" });
    loadCatalog.mockResolvedValue([]);
    const res = await generateLookbook({ userId: "u1", narrative: "x" });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.message).toContain("empty");
  });

  it("returns ok when plan succeeds and skips hero", async () => {
    resolveGemini.mockResolvedValue({ ok: true, apiKey: "gemini-key" });
    loadCatalog.mockResolvedValue(closet);
    step1.mockResolvedValue({
      looks: [
        {
          title: "One",
          description: "d",
          tags: ["daytime"],
          garmentIds: lookStackA,
        },
      ],
      curatorNote: "note",
    });
    const res = await generateLookbook({
      userId: "u1",
      narrative: "Brunch",
      skipHeroImage: true,
    });
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.looks.length).toBeGreaterThan(0);
    expect(step1).toHaveBeenCalledWith(
      expect.objectContaining({ location: "New York, NY" }),
    );
  });

  it("keeps ok when hero images partially fail", async () => {
    resolveGemini.mockResolvedValue({ ok: true, apiKey: "gemini-key" });
    loadCatalog.mockResolvedValue(closet);
    step1.mockResolvedValue({
      looks: [
        {
          title: "Look A",
          description: "a",
          tags: ["daytime"],
          garmentIds: lookStackA,
        },
        {
          title: "Look B",
          description: "b",
          tags: ["evening"],
          garmentIds: lookStackB,
        },
      ],
      curatorNote: "note",
    });
    wearerPhoto.mockResolvedValue(null);
    loadByIds.mockImplementation(async (_userId, ids) =>
      ids.map((id) => {
        const g = closet.find((row) => row.id === id);
        return {
          id,
          name: g?.name ?? id,
          category: g?.category ?? "tops",
          color: null,
          notes: null,
          description: null,
          image_url: `https://example.com/${id}.jpg`,
        };
      }),
    );
    hero
      .mockRejectedValueOnce(new Error("hero failed"))
      .mockResolvedValueOnce(generatedImage("ok"));
    storeHeroImage.mockResolvedValueOnce(HERO_OK_PATH);

    const res = await generateLookbook({
      userId: "u1",
      narrative: "Night out",
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.looks).toHaveLength(2);
    expect(res.looks[0]?.imageUrl).toBeUndefined();
    expect(res.looks[1]?.imageUrl).toBe(HERO_OK_PATH);
  });

  it("reuses a stored Outfit hero instead of generating a new image", async () => {
    const savedUrl = "https://cdn.example.com/saved-outfit.jpg";
    resolveGemini.mockResolvedValue({ ok: true, apiKey: "gemini-key" });
    loadCatalog.mockResolvedValue(closet);
    step1.mockResolvedValue({
      looks: [
        {
          title: "Known look",
          description: "a",
          tags: ["daytime"],
          garmentIds: lookStackA,
        },
        {
          title: "New look",
          description: "b",
          tags: ["evening"],
          garmentIds: lookStackB,
        },
      ],
      curatorNote: "note",
    });
    existingHeroes.mockResolvedValue(
      new Map([[garmentSetKey(lookStackA), savedUrl]]),
    );
    wearerPhoto.mockResolvedValue(null);
    loadByIds.mockImplementation(async (_userId, ids) =>
      ids.map((id) => {
        const g = closet.find((row) => row.id === id);
        return {
          id,
          name: g?.name ?? id,
          category: g?.category ?? "tops",
          color: null,
          notes: null,
          description: null,
          image_url: `https://example.com/${id}.jpg`,
        };
      }),
    );
    hero.mockResolvedValue(generatedImage("new"));
    storeHeroImage.mockResolvedValue(HERO_NEW_PATH);

    const res = await generateLookbook({
      userId: "u1",
      narrative: "Reuse when possible",
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.looks[0]?.imageUrl).toBe(savedUrl);
    expect(res.looks[1]?.imageUrl).toBe(HERO_NEW_PATH);
    expect(storeHeroImage).toHaveBeenCalledTimes(1);
    expect(hero).toHaveBeenCalledTimes(1);
    expect(loadByIds).toHaveBeenCalledTimes(1);
    expect(loadByIds.mock.calls[0]?.[1]).toEqual(lookStackB);
  });

  it("omits committed Outfit tops from the catalog", async () => {
    resolveGemini.mockResolvedValue({ ok: true, apiKey: "gemini-key" });
    loadCatalog.mockResolvedValue(closet);
    outfitsInRange.mockResolvedValue([
      {
        wornOn: "2026-09-14",
        id: "11111111-1111-4111-8111-111111111111",
        name: null,
        imageUrl: null,
        occasion: "casual",
        garmentIds: [GID_A],
      },
    ]);
    step1.mockResolvedValue({
      looks: [
        {
          title: "One",
          description: "d",
          tags: ["daytime"],
          garmentIds: lookStackB,
        },
      ],
      curatorNote: "note",
    });

    const res = await generateLookbook({
      userId: "u1",
      narrative: "Brunch",
      skipHeroImage: true,
    });

    expect(res.ok).toBe(true);
    const validIds = step1.mock.calls[0]![0].validIds;
    expect(validIds.has(GID_A)).toBe(false);
    expect(validIds.has(GID_D)).toBe(true);
  });

  it("rejects pinning a top already on a committed Outfit", async () => {
    resolveGemini.mockResolvedValue({ ok: true, apiKey: "gemini-key" });
    loadCatalog.mockResolvedValue(closet);
    outfitsInRange.mockResolvedValue([
      {
        wornOn: "2026-09-14",
        id: "11111111-1111-4111-8111-111111111111",
        name: null,
        imageUrl: null,
        occasion: "casual",
        garmentIds: [GID_A],
      },
    ]);

    const res = await generateLookbook({
      userId: "u1",
      narrative: "Brunch",
      skipHeroImage: true,
      includedGarmentIds: [GID_A],
    });

    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.message).toMatch(/committed Outfit/i);
    expect(step1).not.toHaveBeenCalled();
  });

  it("rejects a planned look that is missing a bottom or shoes", async () => {
    resolveGemini.mockResolvedValue({ ok: true, apiKey: "gemini-key" });
    loadCatalog.mockResolvedValue(closet);
    step1.mockResolvedValue({
      looks: [
        {
          title: "One",
          description: "d",
          tags: ["daytime"],
          garmentIds: [GID_A],
        },
      ],
      curatorNote: "note",
    });

    const res = await generateLookbook({
      userId: "u1",
      narrative: "Brunch",
      skipHeroImage: true,
    });

    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.message).toBe("Each look needs a bottom.");
  });

  it("rejects duplicate Include ids before planning", async () => {
    resolveGemini.mockResolvedValue({ ok: true, apiKey: "gemini-key" });
    loadCatalog.mockResolvedValue(closet);

    const res = await generateLookbook({
      userId: "u1",
      narrative: "Brunch",
      skipHeroImage: true,
      includedGarmentIds: [GID_A, GID_A],
    });

    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.message).toBe("Include the same piece only once.");
    expect(step1).not.toHaveBeenCalled();
  });

  it("stops when this week's Outfits cannot be loaded", async () => {
    resolveGemini.mockResolvedValue({ ok: true, apiKey: "gemini-key" });
    loadCatalog.mockResolvedValue(closet);
    outfitsInRange.mockRejectedValue(new Error("db down"));

    const res = await generateLookbook({
      userId: "u1",
      narrative: "Brunch",
      skipHeroImage: true,
    });

    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.message).toMatch(/this week's Outfits/i);
    expect(step1).not.toHaveBeenCalled();
  });
});
