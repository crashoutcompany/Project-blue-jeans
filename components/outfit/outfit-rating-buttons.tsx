"use client";

import { ThumbsDown, ThumbsUp } from "lucide-react";
import { useState } from "react";

import {
  useOutfitRating,
  useOutfitRatings,
} from "@/components/outfit/outfit-ratings-provider";
import {
  ratingKeyForGarments,
  type OutfitRating,
} from "@/lib/outfits/outfit-rating";
import { cn } from "@/lib/utils";

const SIZES = {
  xs: { button: "size-6 rounded-md", icon: "size-3" },
  sm: { button: "size-8 rounded-full", icon: "size-4" },
  md: { button: "size-10 rounded-full", icon: "size-4.5" },
} as const;

const TONES = {
  default: {
    idle: "border border-border bg-background text-muted-foreground hover:text-foreground",
    like: "border border-foreground bg-foreground text-background",
    dislike: "border border-foreground bg-foreground text-background",
  },
  /** On a dark photo gradient (Calendar tiles). */
  overlay: {
    idle: "bg-black/40 text-white/85 hover:text-white",
    like: "bg-white text-black",
    dislike: "bg-white text-black",
  },
} as const;

function RatingThumb({
  rating,
  active,
  size,
  tone,
  onTap,
}: {
  rating: OutfitRating;
  active: boolean;
  size: keyof typeof SIZES;
  tone: keyof typeof TONES;
  onTap: (rating: OutfitRating) => void;
}) {
  const Icon = rating === "like" ? ThumbsUp : ThumbsDown;
  const label = rating === "like" ? "Like this outfit" : "Dislike this outfit";
  return (
    <button
      type="button"
      aria-pressed={active}
      aria-label={label}
      title={active ? `${label} (tap again to clear)` : label}
      data-rating={rating}
      onClick={(e) => {
        e.stopPropagation();
        onTap(rating);
      }}
      className={cn(
        "grid shrink-0 place-items-center outline-none transition-[transform,background-color,color] duration-160 ease-[cubic-bezier(0.23,1,0.32,1)]",
        "focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.94] motion-reduce:transform-none",
        SIZES[size].button,
        active ? TONES[tone][rating] : TONES[tone].idle,
      )}
    >
      <Icon
        className={SIZES[size].icon}
        aria-hidden
        fill={active ? "currentColor" : "none"}
      />
    </button>
  );
}

/**
 * Thumbs up / down for a whole outfit. The rating belongs to the garment set,
 * so every look with the same pieces shows the same state. Tapping the other
 * thumb switches; tapping the active one clears. A dislike is only
 * remembered: the look stays on screen and no reason is asked for.
 */
export function OutfitRatingButtons({
  garmentIds,
  size = "sm",
  tone = "default",
  className,
  onError,
}: {
  garmentIds: readonly string[] | undefined | null;
  size?: keyof typeof SIZES;
  tone?: keyof typeof TONES;
  className?: string;
  /** Receives save failures; without it they show under the buttons. */
  onError?: (message: string | null) => void;
}) {
  const store = useOutfitRatings();
  const [localError, setLocalError] = useState<string | null>(null);
  const key = ratingKeyForGarments(garmentIds);
  const current = useOutfitRating(key);
  if (!store || !key) return null;
  const report = onError ?? setLocalError;

  const tap = (tapped: OutfitRating) => {
    report(null);
    void store.tap(key.split(","), tapped).then((res) => {
      if (!res.ok) report(res.message);
    });
  };

  return (
    <div className={cn("flex flex-col gap-1", className)}>
      <div
        role="group"
        aria-label="Rate this outfit"
        className="flex items-center gap-1.5"
        data-testid="outfit-rating"
        data-rating-state={current ?? "none"}
      >
        <RatingThumb
          rating="like"
          active={current === "like"}
          size={size}
          tone={tone}
          onTap={tap}
        />
        <RatingThumb
          rating="dislike"
          active={current === "dislike"}
          size={size}
          tone={tone}
          onTap={tap}
        />
      </div>
      {!onError && localError ? (
        <p className="text-xs text-destructive" role="alert">
          {localError}
        </p>
      ) : null}
    </div>
  );
}
