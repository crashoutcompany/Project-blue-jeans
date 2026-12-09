import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const setGarmentSuggestionFlag = vi.fn();
const refresh = vi.fn();

vi.mock("@/app/actions/garments", () => ({
  setGarmentSuggestionFlag: (...args: unknown[]) =>
    setGarmentSuggestionFlag(...args),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
}));

import { TrySomethingNew } from "@/components/outfit/try-something-new";
import type { TryNewCombo } from "@/lib/outfits/try-something-new";

const combos: TryNewCombo[] = [
  {
    anchorId: "t1",
    garments: [
      { id: "t1", name: "Linen shirt", category: "tops", wearCount: 0 },
      { id: "b1", name: "Jeans", category: "bottoms", wearCount: 8 },
      { id: "s1", name: "Boots", category: "shoes", wearCount: 5 },
    ],
  },
];

describe("TrySomethingNew", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setGarmentSuggestionFlag.mockResolvedValue({ ok: true });
  });
  afterEach(cleanup);

  it("lists each look under the piece it is built around", () => {
    render(<TrySomethingNew combos={combos} />);

    expect(screen.getByTestId("try-new-combo")).toHaveTextContent(
      "Linen shirt · Never worn",
    );
    expect(screen.getByText("Jeans")).toBeInTheDocument();
  });

  it("shows the empty state with a way to the closet", () => {
    render(<TrySomethingNew combos={[]} />);

    expect(screen.getByText(/not enough to suggest yet/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open closet" })).toHaveAttribute(
      "href",
      "/closet",
    );
  });

  it.each([
    ["Never suggest this", "neverSuggest"],
    ["Mark for retirement", "markedForRetirement"],
  ])("saves %s and refreshes the suggestions", async (label, flag) => {
    const user = userEvent.setup();
    render(<TrySomethingNew combos={combos} />);

    await user.click(
      screen.getByRole("button", { name: "Actions for Jeans" }),
    );
    await user.click(await screen.findByRole("menuitem", { name: label }));

    expect(setGarmentSuggestionFlag).toHaveBeenCalledWith("b1", flag, true);
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("shows why a flag could not be saved", async () => {
    const user = userEvent.setup();
    setGarmentSuggestionFlag.mockResolvedValue({
      ok: false,
      message: "Could not save that. Try again in a moment.",
    });
    render(<TrySomethingNew combos={combos} />);

    await user.click(
      screen.getByRole("button", { name: "Actions for Boots" }),
    );
    await user.click(
      await screen.findByRole("menuitem", { name: "Never suggest this" }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not save that.",
    );
    expect(refresh).not.toHaveBeenCalled();
  });
});
