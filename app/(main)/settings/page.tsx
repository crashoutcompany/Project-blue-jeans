import { Suspense } from "react";
import { redirect } from "next/navigation";

import { GoogleAiStudioCard } from "@/components/settings/google-ai-studio-card";
import { InvitesCard } from "@/components/settings/invites-card";
import { OutfitRatingsCard } from "@/components/settings/outfit-ratings-card";
import { LocationCard } from "@/components/settings/location-card";
import { RepeatWindowCard } from "@/components/settings/repeat-window-card";
import { UploadThingCard } from "@/components/settings/uploadthing-card";
import { WearerPhotoCard } from "@/components/settings/wearer-photo-card";
import { Skeleton } from "@/components/ui/skeleton";
import { auth } from "@/lib/auth/server";
import {
  getMembershipPolicyForUser,
  requireAdmittedAccess,
} from "@/lib/auth/admitted";
import { AUTH_SIGN_IN_PATH } from "@/lib/auth/config";
import { getWearerUserId } from "@/lib/auth/wearer";
import { getGoogleAiStudioSettings } from "@/lib/credentials/google-ai-studio";
import { getUploadThingSettings } from "@/lib/credentials/uploadthing";
import { loadOutfitRatingsForSettings } from "@/lib/outfits/outfit-ratings";
import {
  getRepeatWindowDays,
  getWearerLocation,
} from "@/lib/wearer/preferences";
import { getWearerPhoto } from "@/lib/wearer/profile";

function SettingsHeader() {
  return (
    <header className="flex flex-col gap-2">
      <h1 className="font-serif text-2xl tracking-tight text-foreground sm:text-3xl">
        Settings
      </h1>
      <p className="text-sm text-muted-foreground">
        Account preferences for how looks are shown on Today, and the keys
        used to generate them.
      </p>
    </header>
  );
}

function WearerPhotoHeading() {
  return (
    <h2 className="text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">
      Wearer photo
    </h2>
  );
}

function WearerPhotoSection({ imageUrl }: { imageUrl: string | null }) {
  return (
    <div className="flex flex-col gap-3">
      <WearerPhotoHeading />
      <WearerPhotoCard initialImageUrl={imageUrl} />
    </div>
  );
}

function WearerPhotoFallback() {
  return (
    <div className="flex flex-col gap-3">
      <WearerPhotoHeading />
      <div className="flex flex-col gap-5">
        <Skeleton className="mx-auto aspect-[3/4] w-full max-w-xs rounded-none" />
        <Skeleton className="h-10 w-40" />
      </div>
    </div>
  );
}

async function SettingsContent() {
  await requireAdmittedAccess();
  const userId = await getWearerUserId();
  if (!userId) {
    redirect(AUTH_SIGN_IN_PATH);
  }

  const sessionPromise = auth.getSession();
  const photoPromise = getWearerPhoto(userId);
  const { data } = await sessionPromise;
  const membership = data?.user
    ? await getMembershipPolicyForUser(data.user)
    : null;
  const [
    photo,
    googleAiStudio,
    uploadthing,
    location,
    repeatWindowDays,
    outfitRatings,
  ] = await Promise.all([
      photoPromise,
      membership
        ? getGoogleAiStudioSettings(userId, membership)
        : Promise.resolve(null),
      membership
        ? getUploadThingSettings(userId, membership)
        : Promise.resolve(null),
      getWearerLocation(userId),
      getRepeatWindowDays(userId),
      loadOutfitRatingsForSettings(userId),
    ]);

  return (
    <>
      {membership?.accessRole === "owner" ? (
        <div className="flex flex-col gap-3">
          <h2 className="text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">
            Invite Wearers
          </h2>
          <InvitesCard />
        </div>
      ) : null}

      {googleAiStudio ? (
        <div className="flex flex-col gap-3">
          <h2 className="text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">
            Google AI Studio
          </h2>
          <GoogleAiStudioCard initial={googleAiStudio} />
        </div>
      ) : null}

      {uploadthing ? (
        <div className="flex flex-col gap-3">
          <h2 className="text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">
            UploadThing
          </h2>
          <UploadThingCard initial={uploadthing} />
        </div>
      ) : null}

      <div className="flex flex-col gap-3">
        <h2 className="text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">
          Home city
        </h2>
        <LocationCard initialLocation={location ?? ""} />
      </div>

      <div className="flex flex-col gap-3">
        <h2 className="text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">
          Outfit repeats
        </h2>
        <RepeatWindowCard initialDays={repeatWindowDays} />
      </div>

      <div className="flex flex-col gap-3">
        <h2 className="text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">
          Outfit ratings
        </h2>
        <OutfitRatingsCard initial={outfitRatings} />
      </div>

      <WearerPhotoSection imageUrl={photo?.imageUrl ?? null} />
    </>
  );
}

export default function SettingsPage() {
  return (
    <>
      <SettingsHeader />
      <Suspense fallback={<WearerPhotoFallback />}>
        <SettingsContent />
      </Suspense>
    </>
  );
}
