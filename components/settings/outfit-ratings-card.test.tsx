import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const clearAllOutfitRatings = vi.fn();
const clearOutfitRating = vi.fn();

vi.mock("@/app/actions/ratings", () => ({
  clearAllOutfitRatings: (...args: unknown[]) => clearAllOutfitRatings(...args),
  clearOutfitRating: (...args: unknown[]) => clearOutfitRating(...args),
}));

import { OutfitRatingsCard } from "@/components/settings/outfit-ratings-card";
import type { SettingsOutfitRating } from "@/lib/outfits/outfit-ratings";

function entry(key: string, rating: "like" | "dislike"): SettingsOutfitRating {
  return {
    key,
    garmentIds: key.split(","),
    rating,
    updatedAt: "2026-12-01T00:00:00.000Z",
    pieces: [{ id: key.split(",")[0]!, name: `Piece ${key}`, imageUrl: null }],
    removedCount: 0,
  };
}

const entries = [entry("a,b", "like"), entry("c,d", "dislike")];

describe("OutfitRatingsCard", () => {
  beforeEach(() => {
    clearAllOutfitRatings.mockReset();
    clearOutfitRating.mockReset();
    clearAllOutfitRatings.mockResolvedValue({ ok: true });
  });

  afterEach(cleanup);

  it("asks before clearing every rating", async () => {
    const user = userEvent.setup();
    render(<OutfitRatingsCard initial={entries} />);

    await user.click(screen.getByRole("button", { name: "Clear all ratings" }));
    expect(clearAllOutfitRatings).not.toHaveBeenCalled();
    expect(screen.getByText(/Clear all 2 ratings\?/)).toBeInTheDocument();
    expect(screen.getAllByTestId("settings-outfit-rating")).toHaveLength(2);

    await user.click(screen.getByRole("button", { name: "Yes, clear all" }));
    expect(clearAllOutfitRatings).toHaveBeenCalledTimes(1);
    expect(screen.queryAllByTestId("settings-outfit-rating")).toHaveLength(0);
    expect(screen.getByText(/No ratings yet/)).toBeInTheDocument();
  });

  it("keeps every rating when the confirmation is cancelled", async () => {
    const user = userEvent.setup();
    render(<OutfitRatingsCard initial={entries} />);

    await user.click(screen.getByRole("button", { name: "Clear all ratings" }));
    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(clearAllOutfitRatings).not.toHaveBeenCalled();
    expect(screen.getAllByTestId("settings-outfit-rating")).toHaveLength(2);
    expect(
      screen.getByRole("button", { name: "Clear all ratings" }),
    ).toBeInTheDocument();
  });

  it("still clears a single rating in one tap", async () => {
    clearOutfitRating.mockResolvedValue({ ok: true });
    const user = userEvent.setup();
    render(<OutfitRatingsCard initial={entries} />);

    await user.click(screen.getByRole("button", { name: /Clear rating: Piece a,b/ }));
    expect(clearOutfitRating).toHaveBeenCalledWith("a,b");
    expect(screen.getAllByTestId("settings-outfit-rating")).toHaveLength(1);
  });
});
