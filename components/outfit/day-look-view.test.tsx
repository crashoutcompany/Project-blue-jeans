import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/app/actions/garments", () => ({
  setGarmentSuggestionFlag: vi.fn(),
}));

vi.mock("@/app/actions/today", () => ({
  markDayWorn: vi.fn(),
  planMyWeek: vi.fn(),
  regenerateDay: vi.fn(),
  unwearDayForUser: vi.fn(),
  wearThisFit: vi.fn(),
}));

vi.mock("@/components/outfit/generator-sheet", () => ({
  GeneratorSheet: () => null,
}));

const searchParamsHolder = { current: new URLSearchParams() };

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    refresh: vi.fn(),
    replace: vi.fn(),
    push: vi.fn(),
  }),
  usePathname: () => "/",
  useSearchParams: () => searchParamsHolder.current,
}));

import { markDayWorn, regenerateDay } from "@/app/actions/today";
import { DayLookView } from "@/components/outfit/day-look-view";
import type { TodayPageData } from "@/lib/outfits/today-data";

const lookA = {
  kind: "outfit" as const,
  id: "o1",
  title: "Monday outfit",
  heroImageUrl: "https://example.com/mon.jpg",
  garments: [
    {
      id: "g1",
      name: "Tee",
      imageUrl: "https://example.com/tee.jpg",
      category: "tops",
    },
  ],
};

const lookB = {
  kind: "fit" as const,
  id: "f1",
  title: "Tuesday fit",
  heroImageUrl: "https://example.com/tue.jpg",
  garments: [],
  planLookId: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
};

const lookPast = {
  kind: "outfit" as const,
  id: "o0",
  title: "Sunday past",
  heroImageUrl: "https://example.com/sun.jpg",
  garments: [],
};

function baseData(overrides: Partial<TodayPageData> = {}): TodayPageData {
  return {
    todayIso: "2026-08-10",
    weekStartIso: "2026-08-09",
    garmentCount: 2,
    look: lookA,
    weekLooks: {
      "2026-08-10": lookA,
      "2026-08-11": lookB,
    },
    weekPeek: [
      {
        wornOn: "2026-08-09",
        label: "Sun",
        kind: "empty",
        heroImageUrl: null,
      },
      {
        wornOn: "2026-08-10",
        label: "Mon",
        kind: "outfit",
        heroImageUrl: lookA.heroImageUrl,
      },
      {
        wornOn: "2026-08-11",
        label: "Tue",
        kind: "fit",
        heroImageUrl: lookB.heroImageUrl,
      },
      {
        wornOn: "2026-08-12",
        label: "Wed",
        kind: "empty",
        heroImageUrl: null,
      },
      {
        wornOn: "2026-08-13",
        label: "Thu",
        kind: "empty",
        heroImageUrl: null,
      },
      {
        wornOn: "2026-08-14",
        label: "Fri",
        kind: "empty",
        heroImageUrl: null,
      },
      {
        wornOn: "2026-08-15",
        label: "Sat",
        kind: "empty",
        heroImageUrl: null,
      },
    ],
    failedDays: {},
    lastWeek: [],
    hasWearerPhoto: true,
    weatherLine: "New York, NY",
    weekWeather: {},
    lastSimilarDay: null,
    ...overrides,
  };
}

describe("DayLookView", () => {
  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    searchParamsHolder.current = new URLSearchParams();
  });

  it("selects a valid ISO day from the query string", () => {
    searchParamsHolder.current = new URLSearchParams("day=2026-08-11");
    render(<DayLookView data={baseData()} closetGarments={[]} />);

    expect(screen.getByText("Tuesday, August 11")).toBeInTheDocument();
    expect(screen.getByText("Tuesday fit")).toBeInTheDocument();
  });

  it("falls back to today when the day query is malformed", () => {
    searchParamsHolder.current = new URLSearchParams("day=not-a-date");
    render(<DayLookView data={baseData()} closetGarments={[]} />);

    expect(screen.getByText("Monday, August 10")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Monday outfit" }),
    ).toBeInTheDocument();
  });

  it("shows the empty state for a query day with no week look", () => {
    searchParamsHolder.current = new URLSearchParams("day=2026-08-12");
    render(<DayLookView data={baseData()} closetGarments={[]} />);

    expect(screen.getByText("Wednesday, August 12")).toBeInTheDocument();
    expect(screen.getByText("No look for this day yet.")).toBeInTheDocument();
  });

  it("shows the product date above the hero and swaps on week peek tap", async () => {
    const user = userEvent.setup();
    render(<DayLookView data={baseData()} closetGarments={[]} />);

    expect(screen.getByText("Monday, August 10")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Monday outfit" }),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: /Show look for Tuesday, August 11/i }),
    );

    expect(screen.getByText("Tuesday, August 11")).toBeInTheDocument();
    expect(screen.getByText("Tuesday fit")).toBeInTheDocument();
  });

  it("hides mutate CTAs for a past selected day", async () => {
    const user = userEvent.setup();
    const data = baseData({
      weekLooks: {
        "2026-08-10": lookA,
        "2026-08-09": lookPast,
      },
      weekPeek: [
        {
          wornOn: "2026-08-09",
          label: "Sun",
          kind: "outfit",
          heroImageUrl: lookPast.heroImageUrl,
        },
        {
          wornOn: "2026-08-10",
          label: "Mon",
          kind: "outfit",
          heroImageUrl: lookA.heroImageUrl,
        },
      ],
    });
    render(<DayLookView data={data} closetGarments={[]} />);

    await user.click(
      screen.getByRole("button", { name: /Show look for Sunday, August 9/i }),
    );

    expect(screen.getByText("Past look — view only.")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Change look" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Unwear" }),
    ).not.toBeInTheDocument();
  });

  it("keeps the week peek selectable when today has no look", async () => {
    const user = userEvent.setup();
    render(
      <DayLookView
        data={baseData({
          look: null,
          weekLooks: { "2026-08-11": lookB },
        })}
        closetGarments={[]}
      />,
    );

    expect(screen.getByText("No look for today yet.")).toBeInTheDocument();
    expect(
      screen.getByRole("region", { name: "This week" }),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: /Show look for Tuesday, August 11/i }),
    );

    expect(screen.getByText("Tuesday, August 11")).toBeInTheDocument();
    expect(screen.getByText("Tuesday fit")).toBeInTheDocument();
  });

  it("shows the per-day error and Regenerate only on a failed day", async () => {
    const user = userEvent.setup();
    const failure =
      "Couldn't plan Wednesday. The stylist couldn't put an outfit together this time. Try again in a moment.";
    const base = baseData();
    vi.mocked(regenerateDay).mockResolvedValue({ ok: true });
    render(
      <DayLookView
        data={{
          ...base,
          failedDays: { "2026-08-12": failure },
          weekPeek: base.weekPeek.map((d) =>
            d.wornOn === "2026-08-12" ? { ...d, failed: true } : d,
          ),
        }}
        closetGarments={[]}
      />,
    );

    // Today (an Outfit) and Tuesday (a Fit) show no error.
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: /Show look for Tuesday, August 11/i }),
    );
    expect(screen.getByText("Tuesday fit")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    await user.click(
      screen.getByRole("button", {
        name: "Show look for Wednesday, August 12 (couldn't plan)",
      }),
    );
    expect(screen.getByRole("alert")).toHaveTextContent(failure);

    await user.click(
      screen.getByRole("button", { name: "Regenerate this day" }),
    );
    expect(regenerateDay).toHaveBeenCalledWith("2026-08-12");
  });

  it("offers Regenerate this day on a Fit but not on an Outfit", async () => {
    const user = userEvent.setup();
    render(<DayLookView data={baseData()} closetGarments={[]} />);

    expect(
      screen.queryByRole("button", { name: "Regenerate this day" }),
    ).not.toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: /Show look for Tuesday, August 11/i }),
    );
    vi.mocked(regenerateDay).mockResolvedValue({
      ok: false,
      message: "Couldn't plan Tuesday. Try again in a moment.",
    });
    await user.click(
      screen.getByRole("button", { name: "Regenerate this day" }),
    );

    expect(regenerateDay).toHaveBeenCalledWith("2026-08-11");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn't plan Tuesday. Try again in a moment.",
    );
    expect(screen.getByText("Tuesday fit")).toBeInTheDocument();
  });

  describe("last week review before Plan my week", () => {
    const lastWeek = [
      {
        wornOn: "2026-08-03",
        outfitId: "c2eebc99-9c0b-4ef8-bb6d-6bb9bd380a33",
        title: "Monday denim",
        heroImageUrl: "https://cdn.example.com/last-mon.jpg",
        garments: [],
        worn: false,
      },
      {
        wornOn: "2026-08-04",
        outfitId: "d3eebc99-9c0b-4ef8-bb6d-6bb9bd380a44",
        title: "Tuesday knit",
        heroImageUrl: null,
        garments: [],
        worn: true,
      },
    ];

    it("lists last week's Outfits with Wore this above Plan my week", async () => {
      const user = userEvent.setup();
      vi.mocked(markDayWorn).mockResolvedValue({ ok: true });
      render(
        <DayLookView
          data={baseData({ look: null, weekLooks: {}, lastWeek })}
          closetGarments={[]}
        />,
      );

      const review = screen.getByRole("region", { name: "Last week" });
      expect(review).toHaveTextContent("Monday denim");
      expect(review).toHaveTextContent("Tuesday knit");
      expect(
        screen.getByRole("button", { name: "Plan my week" }),
      ).toBeInTheDocument();

      const worn = screen.getByRole("button", {
        name: "Worn on Tue, Aug 4. Tap to undo",
      });
      expect(worn).toHaveAttribute("aria-pressed", "true");

      await user.click(
        screen.getByRole("button", { name: "Wore this on Mon, Aug 3" }),
      );
      expect(markDayWorn).toHaveBeenCalledWith("2026-08-03", true);
    });

    it("undoes a Worn day", async () => {
      const user = userEvent.setup();
      vi.mocked(markDayWorn).mockResolvedValue({ ok: true });
      render(
        <DayLookView
          data={baseData({ look: null, weekLooks: {}, lastWeek })}
          closetGarments={[]}
        />,
      );
      await user.click(
        screen.getByRole("button", { name: "Worn on Tue, Aug 4. Tap to undo" }),
      );
      expect(markDayWorn).toHaveBeenCalledWith("2026-08-04", false);
    });

    it("shows the error and reverts when marking fails", async () => {
      const user = userEvent.setup();
      vi.mocked(markDayWorn).mockResolvedValue({
        ok: false,
        message: "Could not update this day. Try again.",
      });
      render(
        <DayLookView
          data={baseData({ look: null, weekLooks: {}, lastWeek })}
          closetGarments={[]}
        />,
      );
      await user.click(
        screen.getByRole("button", { name: "Wore this on Mon, Aug 3" }),
      );
      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Could not update this day. Try again.",
      );
      expect(
        screen.getByRole("button", { name: "Wore this on Mon, Aug 3" }),
      ).toHaveAttribute("aria-pressed", "false");
    });

    it("is hidden when today already has a look", () => {
      render(
        <DayLookView data={baseData({ lastWeek })} closetGarments={[]} />,
      );
      expect(
        screen.queryByRole("region", { name: "Last week" }),
      ).not.toBeInTheDocument();
    });
  });

  it("shows a later day's forecast and flags a Fit planned for other weather", async () => {
    const user = userEvent.setup();
    render(
      <DayLookView
        data={baseData({
          weekWeather: {
            "2026-08-10": {
              high: "84°",
              wet: false,
              line: "New York, NY · clear sky · 84° / 70° · 0% rain",
            },
            "2026-08-11": {
              high: "64°",
              wet: true,
              line: "New York, NY · rain · 64° / 57° · 90% rain",
              changed:
                "Forecast changed since this was planned: rain is now in the forecast.",
            },
          },
        })}
        closetGarments={[]}
      />,
    );

    // Today keeps the live line (hero and Today card) and has no flag.
    expect(screen.getAllByText("New York, NY")).toHaveLength(2);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();

    await user.click(
      screen.getByRole("button", {
        name: "Show look for Tuesday, August 11, 64° rain, forecast changed",
      }),
    );

    expect(
      screen.getByText("New York, NY · rain · 64° / 57° · 90% rain"),
    ).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(
      /rain is now in the forecast\. Regenerate this day/,
    );
    // The plan is not rewritten: the same Fit is still shown.
    expect(screen.getByText("Tuesday fit")).toBeInTheDocument();
  });

  it("puts the Today card at the top of home, above the hero", () => {
    render(<DayLookView data={baseData()} closetGarments={[]} />);
    const card = screen.getByRole("region", { name: "Today" });
    const hero = screen.getByRole("heading", { name: "Monday outfit" });
    expect(
      card.compareDocumentPosition(hero) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("keeps the Today card off the empty-closet gate", () => {
    render(
      <DayLookView data={baseData({ garmentCount: 0 })} closetGarments={[]} />,
    );
    expect(
      screen.queryByRole("region", { name: "Today" }),
    ).not.toBeInTheDocument();
  });
});
