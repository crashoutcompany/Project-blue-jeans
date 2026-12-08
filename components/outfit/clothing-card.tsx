"use client";

import Image from "next/image";

import type { ClothingCardData } from "@/lib/garments/types";
import { formatWearCount } from "@/lib/garments/wear-count-label";
import { shouldBypassImageOptimizer } from "@/lib/media/display";
import { cn } from "@/lib/utils";

export function ClothingCard({
  garment,
  className,
  selected = false,
  onSelect,
}: {
  garment: ClothingCardData;
  className?: string;
  selected?: boolean;
  onSelect: (garment: ClothingCardData) => void;
}) {
  const swatchHex = garment.colorHex ?? "#e8e8e6";
  const hasRemoteImage = Boolean(garment.imageUrl);
  const wearLabel =
    typeof garment.wearCount === "number"
      ? formatWearCount(garment.wearCount)
      : null;

  const flagLabels = [
    garment.markedForRetirement ? "To retire" : null,
    garment.neverSuggest ? "Not suggested" : null,
  ].filter((label) => label !== null);
  const accessibleName = [
    `View details for ${garment.name}`,
    wearLabel?.toLowerCase(),
    garment.markedForRetirement ? "marked for retirement" : null,
    garment.neverSuggest ? "never suggested" : null,
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <button
      type="button"
      onClick={() => onSelect(garment)}
      aria-label={accessibleName}
      aria-current={selected ? "true" : undefined}
      className={cn(
        "garment-tile group relative aspect-[0.78] min-w-0 cursor-zoom-in overflow-hidden rounded-none bg-transparent outline-none transition-[outline-color] duration-160 ease-[ease] focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-foreground",
        selected
          ? "outline outline-1 outline-offset-2 outline-foreground"
          : null,
        className,
      )}
      style={
        hasRemoteImage ? undefined : { backgroundColor: `${swatchHex}22` }
      }
    >
      {hasRemoteImage ? (
        <Image
          src={garment.imageUrl!}
          alt=""
          fill
          data-garment-image
          className="object-contain"
          sizes="(max-width: 640px) 50vw, (max-width: 1024px) 25vw, 165px"
          unoptimized={shouldBypassImageOptimizer(garment.imageUrl!)}
        />
      ) : (
        <div
          data-garment-image
          className="flex size-full items-center justify-center"
        >
          <span className="text-xs font-medium capitalize text-muted-foreground">
            {garment.imageHint ?? "piece"}
          </span>
        </div>
      )}
      {flagLabels.length > 0 ? (
        <span
          aria-hidden
          className="absolute left-1.5 top-1.5 flex flex-col items-start gap-1"
        >
          {flagLabels.map((label) => (
            <span
              key={label}
              data-testid="garment-flag"
              className="bg-foreground px-1.5 py-0.5 text-[0.6rem] font-medium uppercase tracking-[0.08em] text-background"
            >
              {label}
            </span>
          ))}
        </span>
      ) : null}
      {wearLabel ? (
        <span
          data-testid="garment-wear-count"
          aria-hidden
          className="absolute bottom-1.5 left-1.5 bg-background/85 px-1.5 py-0.5 text-[0.6rem] font-medium uppercase tracking-[0.08em] text-muted-foreground backdrop-blur-[2px]"
        >
          {wearLabel}
        </span>
      ) : null}
    </button>
  );
}
