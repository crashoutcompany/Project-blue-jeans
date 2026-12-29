"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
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
  /** Subscribe to rating changes (for `useSyncExternalStore`). */
  subscribe: (listener: () => void) => () => void;
  ratingFor: (key: string) => OutfitRating | null;
  /** Tap a thumb: switch to it, or clear it when it is already active. */
  tap: (garmentIds: readonly string[], tapped: OutfitRating) => Promise<RateResult>;
  /** Settings cleared ratings on the server; drop them here too. */
  forget: (keys: readonly string[] | "all") => void;
  /** Fetch the server's ratings, keeping any tapped since the fetch began. */
  load: () => Promise<void>;
};

/**
 * Ratings live outside React state, so the context value never changes.
 * The provider sits in the shell and hydrates first; a context update that
 * lands before a page's streamed Suspense content hydrates makes React
 * client-render that boundary again, and e2e saw a stale hidden copy of the
 * page left behind. Buttons read the store with `useSyncExternalStore`,
 * which hydrates from the empty server snapshot and then catches up.
 */
function createOutfitRatingsStore(): OutfitRatingsStore {
  let ratings: ReadonlyMap<string, OutfitRating> = new Map();
  // Keys tapped since the last load started; a load must not undo them.
  let touched = new Set<string>();
  const listeners = new Set<() => void>();

  function set(next: ReadonlyMap<string, OutfitRating>) {
    ratings = next;
    for (const listener of listeners) listener();
  }

  async function load() {
    touched = new Set();
    const res = await fetchRatings();
    if (!res?.ok) return;
    const next = new Map(res.ratings.map((r) => [r.key, r.rating]));
    for (const key of touched) {
      const local = ratings.get(key);
      if (local) next.set(key, local);
      else next.delete(key);
    }
    set(next);
  }

  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    ratingFor: (key) => ratings.get(key) ?? null,
    async tap(garmentIds, tapped) {
      const key = ratingKeyForGarments(garmentIds);
      if (!key) return { ok: false, message: "Nothing to rate." };
      const next = nextOutfitRating(ratings.get(key) ?? null, tapped);
      touched.add(key);
      const map = new Map(ratings);
      if (next) map.set(key, next);
      else map.delete(key);
      set(map);
      const res = await putRating(key.split(","), next);
      if (res?.ok) return { ok: true };
      // Put back whatever the server holds.
      void load();
      return {
        ok: false,
        message:
          res && !res.ok ? res.message : "Could not save your rating. Try again.",
      };
    },
    forget(keys) {
      if (keys === "all") {
        set(new Map());
        return;
      }
      const map = new Map(ratings);
      for (const key of keys) map.delete(key);
      set(map);
    },
    load,
  };
}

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
  const [store] = useState(createOutfitRatingsStore);

  useEffect(() => {
    // First load waits for the document to finish streaming, so nothing
    // changes while the page's late Suspense content is still arriving.
    function onLoad() {
      void store.load();
    }
    if (document.readyState === "complete") onLoad();
    else window.addEventListener("load", onLoad, { once: true });
    function onVisible() {
      if (document.visibilityState === "visible") void store.load();
    }
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("load", onLoad);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [store]);

  return (
    <OutfitRatingsContext.Provider value={store}>
      {children}
    </OutfitRatingsContext.Provider>
  );
}

const noopSubscribe = () => () => {};

/**
 * The rating stored for `key`. `null` while hydrating (the server knows no
 * ratings), outside the provider, or when the outfit is unrated.
 */
export function useOutfitRating(key: string): OutfitRating | null {
  const store = useContext(OutfitRatingsContext);
  return useSyncExternalStore(
    store?.subscribe ?? noopSubscribe,
    () => (store && key ? store.ratingFor(key) : null),
    () => null,
  );
}

/** The ratings store, or `null` outside {@link OutfitRatingsProvider}. */
export function useOutfitRatings(): OutfitRatingsStore | null {
  return useContext(OutfitRatingsContext);
}
