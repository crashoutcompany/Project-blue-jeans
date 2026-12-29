import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({
  getSql: vi.fn(),
  requireSql: vi.fn(),
}));

import { getSql, requireSql } from "@/lib/db";
import {
  clearOutfitRatings,
  loadOutfitRatings,
  saveOutfitRating,
} from "@/lib/outfits/outfit-ratings";

const A = "f47ac10b-58cc-4372-a567-0e02b2c3d479";
const B = "b47ac10b-58cc-4372-a567-0e02b2c3d479";
const C = "c47ac10b-58cc-4372-a567-0e02b2c3d479";

type Call = { text: string; values: unknown[] };

function mockSql(rows: unknown[] = []) {
  const calls: Call[] = [];
  const sql = vi.fn((strings: TemplateStringsArray, ...values: unknown[]) => {
    calls.push({ text: strings.join("?"), values });
    return Promise.resolve(rows);
  });
  vi.mocked(requireSql).mockReturnValue(sql as never);
  vi.mocked(getSql).mockReturnValue(sql as never);
  return calls;
}

describe("saveOutfitRating", () => {
  beforeEach(() => vi.clearAllMocks());

  it("stores one row per user and normalized set", async () => {
    const calls = mockSql([{ garment_set_key: "x" }]);
    const res = await saveOutfitRating("u1", [C, A, B, A], "like");

    expect(res).toEqual({
      ok: true,
      key: [A, B, C].sort().join(","),
      rating: "like",
    });
    expect(calls).toHaveLength(1);
    const { text, values } = calls[0]!;
    expect(text).toMatch(/INSERT INTO outfit_ratings/);
    expect(text).toMatch(/ON CONFLICT \(user_id, garment_set_key\) DO UPDATE/);
    // Every piece must be one of this user's garments.
    expect(text).toMatch(/FROM garments\s+WHERE user_id = \?/);
    expect(values[0]).toBe("u1");
    expect(values).toContain([A, B, C].sort().join(","));
    expect(values.filter((v) => v === "u1").length).toBeGreaterThanOrEqual(2);
  });

  it("refuses pieces that are not the user's", async () => {
    mockSql([]);
    const res = await saveOutfitRating("u1", [A, B], "dislike");
    expect(res).toEqual({ ok: false, message: "That outfit was not found." });
  });

  it("clears with null, scoped to the user", async () => {
    const calls = mockSql();
    const res = await saveOutfitRating("u1", [B, A], null);
    expect(res).toEqual({
      ok: true,
      key: [A, B].sort().join(","),
      rating: null,
    });
    expect(calls[0]!.text).toMatch(/DELETE FROM outfit_ratings\s+WHERE user_id = \?/);
    expect(calls[0]!.values).toEqual(["u1", [A, B].sort().join(",")]);
  });

  it("rejects ids that are not garment uuids without touching the database", async () => {
    const calls = mockSql();
    const res = await saveOutfitRating("u1", ["not-a-uuid"], "like");
    expect(res.ok).toBe(false);
    expect(calls).toHaveLength(0);
  });
});

describe("clearOutfitRatings", () => {
  beforeEach(() => vi.clearAllMocks());

  it("clears all of one user's ratings", async () => {
    const calls = mockSql();
    await clearOutfitRatings("u1");
    expect(calls[0]!.text).toMatch(/DELETE FROM outfit_ratings WHERE user_id = \?/);
    expect(calls[0]!.values).toEqual(["u1"]);
  });
});

describe("loadOutfitRatings", () => {
  beforeEach(() => vi.clearAllMocks());

  it("reads only the user's rows", async () => {
    const calls = mockSql([
      {
        garment_set_key: `${A},${B}`,
        garment_ids: [A, B],
        rating: "dislike",
        updated_at: "2026-12-01T10:00:00Z",
      },
    ]);
    const rows = await loadOutfitRatings("u1");
    expect(calls[0]!.text).toMatch(/WHERE user_id = \?/);
    expect(calls[0]!.values[0]).toBe("u1");
    expect(rows).toEqual([
      {
        key: `${A},${B}`,
        garmentIds: [A, B],
        rating: "dislike",
        updatedAt: "2026-12-01T10:00:00.000Z",
      },
    ]);
  });
});
