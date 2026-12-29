import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const listMyOutfitRatings = vi.fn();
const rateOutfit = vi.fn();

/** The provider's GET / PUT to /api/outfit-ratings, routed to the mocks. */
const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
  const body =
    init?.method === "PUT"
      ? await (async () => {
          const { garmentIds, rating } = JSON.parse(String(init.body));
          return rateOutfit(garmentIds, rating);
        })()
      : await listMyOutfitRatings();
  return {
    ok: Boolean(body?.ok),
    json: async () => body,
  } as Response;
});

import { OutfitRatingButtons } from "@/components/outfit/outfit-rating-buttons";
import { OutfitRatingsProvider } from "@/components/outfit/outfit-ratings-provider";

const A = "f47ac10b-58cc-4372-a567-0e02b2c3d479";
const B = "b47ac10b-58cc-4372-a567-0e02b2c3d479";
const C = "c47ac10b-58cc-4372-a567-0e02b2c3d479";
const KEY = [A, B, C].sort().join(",");

function renderTwoSurfaces() {
  return render(
    <OutfitRatingsProvider>
      <div data-testid="today">
        <OutfitRatingButtons garmentIds={[A, B, C]} />
      </div>
      {/* Same pieces in another order: the same outfit. */}
      <div data-testid="calendar">
        <OutfitRatingButtons garmentIds={[C, B, A]} />
      </div>
      <div data-testid="other">
        <OutfitRatingButtons garmentIds={[A, B]} />
      </div>
    </OutfitRatingsProvider>,
  );
}

function state(testId: string) {
  return within(screen.getByTestId(testId))
    .getByTestId("outfit-rating")
    .getAttribute("data-rating-state");
}

function thumb(testId: string, name: RegExp) {
  return within(screen.getByTestId(testId)).getByRole("button", { name });
}

describe("OutfitRatingButtons", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    listMyOutfitRatings.mockReset();
    rateOutfit.mockReset();
    listMyOutfitRatings.mockResolvedValue({ ok: true, ratings: [] });
    rateOutfit.mockImplementation(async (ids: string[], rating: unknown) => ({
      ok: true,
      key: ids.join(","),
      rating,
    }));
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("shows the stored rating on every look with the same pieces", async () => {
    listMyOutfitRatings.mockResolvedValue({
      ok: true,
      ratings: [{ key: KEY, rating: "dislike" }],
    });
    renderTwoSurfaces();
    await waitFor(() => expect(state("today")).toBe("dislike"));
    expect(state("calendar")).toBe("dislike");
    expect(state("other")).toBe("none");
  });

  it("switches with the other thumb and clears with the active one, in sync", async () => {
    const user = userEvent.setup();
    renderTwoSurfaces();
    await waitFor(() => expect(listMyOutfitRatings).toHaveBeenCalled());

    await user.click(thumb("today", /^like this outfit$/i));
    expect(state("today")).toBe("like");
    expect(state("calendar")).toBe("like");
    expect(thumb("calendar", /^like this outfit$/i)).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(rateOutfit).toHaveBeenLastCalledWith(KEY.split(","), "like");

    await user.click(thumb("calendar", /^dislike this outfit$/i));
    expect(state("today")).toBe("dislike");
    expect(rateOutfit).toHaveBeenLastCalledWith(KEY.split(","), "dislike");

    await user.click(thumb("today", /^dislike this outfit$/i));
    expect(state("today")).toBe("none");
    expect(state("calendar")).toBe("none");
    expect(rateOutfit).toHaveBeenLastCalledWith(KEY.split(","), null);
    expect(state("other")).toBe("none");
  });

  it("restores the saved state and says so when a save fails", async () => {
    const user = userEvent.setup();
    rateOutfit.mockResolvedValue({ ok: false, message: "Could not save." });
    renderTwoSurfaces();
    await waitFor(() => expect(listMyOutfitRatings).toHaveBeenCalledTimes(1));

    await user.click(thumb("today", /^like this outfit$/i));
    expect(
      await within(screen.getByTestId("today")).findByRole("alert"),
    ).toHaveTextContent("Could not save.");
    await waitFor(() => expect(state("today")).toBe("none"));
    expect(listMyOutfitRatings).toHaveBeenCalledTimes(2);
  });

  it("renders nothing without pieces or outside the provider", () => {
    render(
      <>
        <div data-testid="no-provider">
          <OutfitRatingButtons garmentIds={[A]} />
        </div>
        <OutfitRatingsProvider>
          <div data-testid="no-pieces">
            <OutfitRatingButtons garmentIds={[]} />
          </div>
        </OutfitRatingsProvider>
      </>,
    );
    expect(screen.getByTestId("no-provider")).toBeEmptyDOMElement();
    expect(screen.getByTestId("no-pieces")).toBeEmptyDOMElement();
  });
});
