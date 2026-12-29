"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  nextOutfitRating,
  ratingKeyForGarments,
  type OutfitRating,
} from "@/lib/outfits/outfit-rating";

type RateResult = { ok: true } | { ok: false; message: string };

type ListResponse =
  | { ok: true; ratings: { key: string; rating: OutfitRating }[] }
  | { ok: false; message: string };

const ENDPOINT = "/api/outfit-ratings";

/** Plain fetches, not Server Actions: see app/api/outfit-ratings/route.ts. */
async function fetchRatings(): Promise<ListResponse | null> {
  try {
    const res = await fetch(ENDPOINT, {
      credentials: "same-origin",
      cache: "no-store",
    });
    if (!res.ok) return null;
    return (await res.json()) as ListResponse;
  } catch {
    return null;
  }
}

async function putRating(
  garmentIds: string[],
  rating: OutfitRating | null,
): Promise<RateResult | null> {
  try {
    const res = await fetch(ENDPOINT, {
      method: "PUT",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ garmentIds, rating }),
    });
    const json = (await res.json()) as RateResult;
    return res.ok && json.ok ? { ok: true } : json;
  } catch {
    return null;
  }
}

type OutfitRatingsStore = {
  ratingFor: (key: string) => OutfitRating | null;
  /** Tap a thumb: switch to it, or clear it when it is already active. */
  tap: (garmentIds: readonly string[], tapped: OutfitRating) => Promise<RateResult>;
  /** Settings cleared ratings on the server; drop them here too. */
  forget: (keys: readonly string[] | "all") => void;
};

const OutfitRatingsContext = createContext<OutfitRatingsStore | null>(null);

/**
 * One rating per garment set, shared by every look on screen: Today, the
 * Generator, Calendar, Last week. Loaded from the server on mount and when
 * the tab comes back into view, so a rating made on another device shows up.
 * Taps update every matching look at once, then save.
 */
export function OutfitRatingsProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [ratings, setRatings] = useState<ReadonlyMap<string, OutfitRating>>(
    () => new Map(),
  );
  // Keys tapped since the last load started; a load must not undo them.
  const touchedRef = useRef<Set<string>>(new Set());

  const load = useCallback(async () => {
    touchedRef.current = new Set();
    const res = await fetchRatings();
    if (!res?.ok) return;
    const touched = touchedRef.current;
    setRatings((current) => {
      const next = new Map(res.ratings.map((r) => [r.key, r.rating]));
      for (const key of touched) {
        const local = current.get(key);
        if (local) next.set(key, local);
        else next.delete(key);
      }
      return next;
    });
  }, []);

  useEffect(() => {
    void load();
    function onVisible() {
      if (document.visibilityState === "visible") void load();
    }
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [load]);

  const tap = useCallback(
    async (garmentIds: readonly string[], tapped: OutfitRating) => {
      const key = ratingKeyForGarments(garmentIds);
      if (!key) return { ok: false as const, message: "Nothing to rate." };
      const next = nextOutfitRating(ratings.get(key) ?? null, tapped);
      touchedRef.current.add(key);
      setRatings((current) => {
        const map = new Map(current);
        if (next) map.set(key, next);
        else map.delete(key);
        return map;
      });
      const res = await putRating(key.split(","), next);
      if (res?.ok) return { ok: true as const };
      // Put back whatever the server holds.
      void load();
      return {
        ok: false as const,
        message:
          res && !res.ok ? res.message : "Could not save your rating. Try again.",
      };
    },
    [load, ratings],
  );

  const forget = useCallback((keys: readonly string[] | "all") => {
    setRatings((current) => {
      if (keys === "all") return new Map();
      const map = new Map(current);
      for (const key of keys) map.delete(key);
      return map;
    });
  }, []);

  const store = useMemo<OutfitRatingsStore>(
    () => ({
      ratingFor: (key) => ratings.get(key) ?? null,
      tap,
      forget,
    }),
    [ratings, tap, forget],
  );

  return (
    <OutfitRatingsContext.Provider value={store}>
      {children}
    </OutfitRatingsContext.Provider>
  );
}

/** The ratings store, or `null` outside {@link OutfitRatingsProvider}. */
export function useOutfitRatings(): OutfitRatingsStore | null {
  return useContext(OutfitRatingsContext);
}
