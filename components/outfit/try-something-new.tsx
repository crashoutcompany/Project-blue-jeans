"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Ellipsis } from "lucide-react";

import { setGarmentSuggestionFlag } from "@/app/actions/garments";
import { OutfitRatingButtons } from "@/components/outfit/outfit-rating-buttons";
import { buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { GarmentSuggestionFlag } from "@/lib/garments/types";
import { formatWearCount } from "@/lib/garments/wear-count-label";
import { shouldBypassImageOptimizer } from "@/lib/media/display";
import type { TryNewCombo } from "@/lib/outfits/try-something-new";
import { cn } from "@/lib/utils";

const FLAG_ACTIONS: { flag: GarmentSuggestionFlag; label: string }[] = [
  { flag: "neverSuggest", label: "Never suggest this" },
  { flag: "markedForRetirement", label: "Mark for retirement" },
];

/**
 * Today → looks built around the least-worn pieces. Each piece can be taken out
 * of suggestions here; that is undone from the piece in the Closet.
 */
export function TrySomethingNew({ combos }: { combos: TryNewCombo[] }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function setFlag(id: string, flag: GarmentSuggestionFlag) {
    setError(null);
    startTransition(async () => {
      try {
        const result = await setGarmentSuggestionFlag(id, flag, true);
        if (!result.ok) {
          setError(result.message);
          return;
        }
        router.refresh();
      } catch (e) {
        console.error("[today] suggestion flag", e);
        setError("Could not save that. Try again in a moment.");
      }
    });
  }

  return (
    <section
      className="flex flex-col gap-4"
      aria-labelledby="try-something-new-heading"
      aria-busy={pending}
    >
      <div className="flex flex-col gap-1">
        <h2
          id="try-something-new-heading"
          className="text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground"
        >
          Try something new
        </h2>
        {combos.length > 0 ? (
          <p className="text-sm text-muted-foreground">
            Built around the pieces you wear least.
          </p>
        ) : null}
      </div>

      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}

      {combos.length === 0 ? (
        <div className="flex flex-col items-start gap-3">
          <p className="max-w-sm text-sm text-muted-foreground">
            Not enough to suggest yet. This needs a few tops, bottoms, and shoes
            that make at least three looks you haven&apos;t worn. Add clothes, or
            allow flagged pieces again from your closet.
          </p>
          <Link
            href="/closet"
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            Open closet
          </Link>
        </div>
      ) : (
        <ul className="flex flex-col gap-6">
          {combos.map((combo) => {
            const anchor = combo.garments[0]!;
            return (
              <li
                key={combo.anchorId}
                data-testid="try-new-combo"
                className="flex flex-col gap-2"
              >
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm text-foreground">
                    {anchor.name}
                    <span className="text-muted-foreground">
                      {" · "}
                      {formatWearCount(anchor.wearCount ?? 0)}
                    </span>
                  </p>
                  <OutfitRatingButtons
                    garmentIds={combo.garments.map((g) => g.id)}
                    onError={setError}
                  />
                </div>
                <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4 sm:gap-3">
                  {combo.garments.map((g) => (
                    <li key={g.id} className="flex min-w-0 flex-col gap-1.5">
                      <div
                        className={cn(
                          "garment-tile relative aspect-[0.78] overflow-hidden rounded-xl bg-muted",
                          g.id === combo.anchorId && "ring-1 ring-foreground",
                        )}
                      >
                        {g.imageUrl ? (
                          <Image
                            src={g.imageUrl}
                            alt=""
                            fill
                            data-garment-image
                            className="object-cover"
                            sizes="(max-width: 640px) 33vw, 11rem"
                            unoptimized={shouldBypassImageOptimizer(g.imageUrl)}
                          />
                        ) : null}
                        <DropdownMenu>
                          <DropdownMenuTrigger
                            aria-label={`Actions for ${g.name}`}
                            disabled={pending}
                            className="absolute right-1.5 top-1.5 grid size-8 place-items-center rounded-full bg-background/90 text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                          >
                            <Ellipsis className="size-4" aria-hidden />
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-auto">
                            {FLAG_ACTIONS.map((action) => (
                              <DropdownMenuItem
                                key={action.flag}
                                onClick={() => setFlag(g.id, action.flag)}
                              >
                                {action.label}
                              </DropdownMenuItem>
                            ))}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                      <p className="line-clamp-2 text-xs leading-snug text-muted-foreground">
                        {g.name}
                      </p>
                    </li>
                  ))}
                </ul>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
