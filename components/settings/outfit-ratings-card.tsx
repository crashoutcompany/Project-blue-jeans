"use client";

import { ThumbsDown, ThumbsUp } from "lucide-react";
import Image from "next/image";
import { useState, useTransition } from "react";

import {
  clearAllOutfitRatings,
  clearOutfitRating,
} from "@/app/actions/ratings";
import { useOutfitRatings } from "@/components/outfit/outfit-ratings-provider";
import { Button } from "@/components/ui/button";
import { shouldBypassImageOptimizer } from "@/lib/media/display";
import type { SettingsOutfitRating } from "@/lib/outfits/outfit-ratings";

function RatingRow({
  entry,
  disabled,
  onClear,
}: {
  entry: SettingsOutfitRating;
  disabled: boolean;
  onClear: () => void;
}) {
  const liked = entry.rating === "like";
  const Icon = liked ? ThumbsUp : ThumbsDown;
  const names = entry.pieces.map((p) => p.name).join(", ");
  const removed =
    entry.removedCount > 0
      ? `${entry.removedCount} removed piece${entry.removedCount === 1 ? "" : "s"}`
      : "";
  const summary = [names, removed].filter(Boolean).join(" · ") || "Removed pieces";
  return (
    <li
      className="flex items-center gap-3 py-3"
      data-testid="settings-outfit-rating"
      data-rating={entry.rating}
    >
      <span
        className="grid size-8 shrink-0 place-items-center rounded-full bg-muted text-foreground"
        aria-label={liked ? "Liked" : "Disliked"}
        role="img"
      >
        <Icon className="size-4" aria-hidden />
      </span>
      <ul className="flex shrink-0 -space-x-2" aria-hidden>
        {entry.pieces.slice(0, 4).map((piece) => (
          <li
            key={piece.id}
            className="relative size-9 overflow-hidden rounded-lg border-2 border-background bg-muted"
          >
            {piece.imageUrl ? (
              <Image
                src={piece.imageUrl}
                alt=""
                fill
                className="object-cover"
                sizes="36px"
                unoptimized={shouldBypassImageOptimizer(piece.imageUrl)}
              />
            ) : null}
          </li>
        ))}
      </ul>
      <p className="min-w-0 flex-1 text-sm text-foreground line-clamp-2">
        {summary}
      </p>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        disabled={disabled}
        aria-label={`Clear rating: ${summary}`}
        onClick={onClear}
      >
        Clear
      </Button>
    </li>
  );
}

/**
 * Settings → Outfit ratings: every outfit the Wearer liked or disliked, with
 * a way to clear one or all. Clearing here also clears the thumbs on screen.
 */
export function OutfitRatingsCard({
  initial,
}: {
  /** `null` when the list could not be loaded. */
  initial: SettingsOutfitRating[] | null;
}) {
  const store = useOutfitRatings();
  const [entries, setEntries] = useState(initial ?? []);
  const [error, setError] = useState<string | null>(
    initial === null ? "Could not load your ratings. Refresh to try again." : null,
  );
  const [pending, startTransition] = useTransition();
  // "Clear all ratings" asks once before wiping every rating.
  const [confirmingClearAll, setConfirmingClearAll] = useState(false);

  function clearOne(key: string) {
    setError(null);
    startTransition(async () => {
      const res = await clearOutfitRating(key);
      if (!res.ok) {
        setError(res.message);
        return;
      }
      setEntries((list) => list.filter((e) => e.key !== key));
      store?.forget([key]);
    });
  }

  function clearAll() {
    setError(null);
    startTransition(async () => {
      const res = await clearAllOutfitRatings();
      if (!res.ok) {
        setError(res.message);
        return;
      }
      setEntries([]);
      setConfirmingClearAll(false);
      store?.forget("all");
    });
  }

  const likes = entries.filter((e) => e.rating === "like").length;
  const dislikes = entries.length - likes;

  return (
    <div className="flex flex-col gap-3" data-testid="outfit-ratings-card">
      <p className="text-xs text-muted-foreground">
        The Generator and Plan my week never suggest an outfit you disliked,
        and lean toward the pieces and pairings in ones you liked.
      </p>
      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
      {entries.length === 0 ? (
        initial === null ? null : (
          <p className="text-sm text-muted-foreground">
            No ratings yet. Use the thumbs on any outfit.
          </p>
        )
      ) : (
        <>
          <p className="text-sm text-foreground">
            {likes} liked · {dislikes} disliked
          </p>
          <ul className="flex flex-col divide-y divide-border">
            {entries.map((entry) => (
              <RatingRow
                key={entry.key}
                entry={entry}
                disabled={pending}
                onClear={() => clearOne(entry.key)}
              />
            ))}
          </ul>
          {confirmingClearAll ? (
            <div
              role="group"
              aria-labelledby="clear-all-ratings-confirm"
              className="flex flex-col gap-2 rounded-xl border border-border p-3"
            >
              <p id="clear-all-ratings-confirm" className="text-sm text-foreground">
                Clear all {entries.length} rating
                {entries.length === 1 ? "" : "s"}? The Generator and Plan my
                week will stop using them. This can&apos;t be undone.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  disabled={pending}
                  onClick={clearAll}
                >
                  {pending ? "Clearing…" : "Yes, clear all"}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={pending}
                  onClick={() => setConfirmingClearAll(false)}
                >
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-fit"
              disabled={pending}
              onClick={() => {
                setError(null);
                setConfirmingClearAll(true);
              }}
            >
              Clear all ratings
            </Button>
          )}
        </>
      )}
    </div>
  );
}
