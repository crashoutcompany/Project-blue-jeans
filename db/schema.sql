-- Neon / Postgres schema for a fresh database. `pnpm db:migrate` applies this
-- file, then each db/migrations/*.sql not yet recorded in schema_migrations.
-- Every statement here is idempotent, so re-running it is safe, but it only
-- creates what is missing: it will not alter an existing table, column, or
-- constraint. Changing an existing database means a new idempotent file in
-- db/migrations/ (applied in file-name order) alongside the edit here. Anything
-- here that depends on a column a migration adds must be guarded, because this
-- file runs before the migrations.
--
-- Images: rows store owned `/api/media/<media_assets.id>` display paths;
-- `uploadthing_key` / `media_assets.provider_file_key` address the file in
-- UploadThing for delete and lookup.

-- Better Auth 1.x core schema. Names and camelCase columns are canonical.
CREATE TABLE IF NOT EXISTS "user" (
  "id" text PRIMARY KEY,
  "name" text NOT NULL,
  "email" text NOT NULL UNIQUE,
  "emailVerified" boolean NOT NULL,
  "image" text,
  "createdAt" timestamptz NOT NULL,
  "updatedAt" timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS "session" (
  "id" text PRIMARY KEY,
  "userId" text NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE,
  "token" text NOT NULL UNIQUE,
  "expiresAt" timestamptz NOT NULL,
  "ipAddress" text,
  "userAgent" text,
  "createdAt" timestamptz NOT NULL,
  "updatedAt" timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS session_user_id_idx ON "session" ("userId");

CREATE TABLE IF NOT EXISTS "account" (
  "id" text PRIMARY KEY,
  "userId" text NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE,
  "accountId" text NOT NULL,
  "providerId" text NOT NULL,
  "accessToken" text,
  "refreshToken" text,
  "accessTokenExpiresAt" timestamptz,
  "refreshTokenExpiresAt" timestamptz,
  "scope" text,
  "idToken" text,
  "password" text,
  "createdAt" timestamptz NOT NULL,
  "updatedAt" timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS account_user_id_idx ON "account" ("userId");

CREATE TABLE IF NOT EXISTS "verification" (
  "id" text PRIMARY KEY,
  "identifier" text NOT NULL,
  "value" text NOT NULL,
  "expiresAt" timestamptz NOT NULL,
  "createdAt" timestamptz NOT NULL,
  "updatedAt" timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS verification_identifier_idx
  ON "verification" ("identifier");

-- Enum: category for each garment.
DO $$ BEGIN
  CREATE TYPE garment_category AS ENUM (
    'tops',
    'bottoms',
    'shoes',
    'outerwear',
    'accessories'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- Enum: where / how formal the outfit was (aligns with closet filter language).
DO $$ BEGIN
  CREATE TYPE outfit_occasion AS ENUM (
    'everyday',
    'casual',
    'business',
    'evening',
    'office',
    'gala'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE weekly_plan_status AS ENUM (
    'draft',
    'completed',
    'failed'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE wearer_access_role AS ENUM ('owner', 'wearer');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE wearer_membership_status AS ENUM ('active', 'deleting');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE provider_kind AS ENUM ('google_ai_studio', 'uploadthing');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE credential_source AS ENUM ('platform_env', 'user_byok');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE provider_connection_status AS ENUM (
    'active',
    'action_required',
    'disabled'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE media_kind AS ENUM ('closet_image', 'wearer_photo', 'outfit_hero');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- Admission, authorization, and provider funding are separate account policies.
CREATE TABLE IF NOT EXISTS wearer_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email_normalized text NOT NULL,
  token_hash text NOT NULL UNIQUE,
  invited_by_user_id text NOT NULL,
  expires_at timestamptz NOT NULL,
  accepted_at timestamptz,
  accepted_user_id text,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS wearer_invitations_open_email_uidx
  ON wearer_invitations (email_normalized)
  WHERE accepted_at IS NULL AND revoked_at IS NULL;
-- Expired unused rows are deleted in createWearerInvite; now() cannot appear
-- in a unique index predicate.
CREATE INDEX IF NOT EXISTS wearer_invitations_invited_by_idx
  ON wearer_invitations (invited_by_user_id);

CREATE TABLE IF NOT EXISTS wearer_memberships (
  user_id text PRIMARY KEY REFERENCES "user" ("id") ON DELETE CASCADE,
  access_role wearer_access_role NOT NULL DEFAULT 'wearer',
  credential_source credential_source NOT NULL DEFAULT 'user_byok',
  status wearer_membership_status NOT NULL DEFAULT 'active',
  invited_by_user_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, credential_source),
  CHECK (
    (access_role = 'owner' AND credential_source = 'platform_env')
    OR
    (access_role = 'wearer' AND credential_source = 'user_byok')
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS wearer_memberships_single_owner_uidx
  ON wearer_memberships (access_role)
  WHERE access_role = 'owner' AND status = 'active';

-- A connection identifies the provider account/app. Secrets are versioned separately.
CREATE TABLE IF NOT EXISTS provider_connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  provider provider_kind NOT NULL,
  credential_source credential_source NOT NULL,
  status provider_connection_status NOT NULL DEFAULT 'active',
  external_account_id text,
  is_default boolean NOT NULL DEFAULT true,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  last_validated_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (user_id, credential_source)
    REFERENCES wearer_memberships (user_id, credential_source) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS provider_connections_user_id_idx
  ON provider_connections (user_id);
CREATE UNIQUE INDEX IF NOT EXISTS provider_connections_user_default_uidx
  ON provider_connections (user_id, provider)
  WHERE is_default = true;
CREATE UNIQUE INDEX IF NOT EXISTS provider_connections_uploadthing_app_uidx
  ON provider_connections (external_account_id)
  WHERE provider = 'uploadthing' AND external_account_id IS NOT NULL;

-- Ciphertext is AES-256-GCM. The versioned master key never lives in Postgres.
CREATE TABLE IF NOT EXISTS provider_credentials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  connection_id uuid NOT NULL
    REFERENCES provider_connections (id) ON DELETE CASCADE,
  ciphertext bytea NOT NULL,
  iv bytea NOT NULL,
  auth_tag bytea NOT NULL,
  encryption_key_version integer NOT NULL CHECK (encryption_key_version > 0),
  -- Deprecated, always NULL: keys are write-only, so no last-4 hint is kept.
  -- Kept only so deployments that still SELECT it keep working; a follow-up
  -- drops it (see docs/byok-foundation.md).
  secret_hint text,
  tested_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS provider_credentials_active_connection_uidx
  ON provider_credentials (connection_id)
  WHERE revoked_at IS NULL;

-- Scrub last-4 hints written before keys became write-only. Safe to re-run,
-- and a no-op once the column is dropped.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = current_schema()
      AND table_name = 'provider_credentials'
      AND column_name = 'secret_hint'
  ) THEN
    UPDATE provider_credentials SET secret_hint = NULL
    WHERE secret_hint IS NOT NULL;
  END IF;
END $$;

-- Fixed-window BYOK validation counter; see lib/credentials/validation-rate-limit.ts.
CREATE TABLE IF NOT EXISTS provider_validation_attempts (
  user_id text NOT NULL
    REFERENCES wearer_memberships (user_id) ON DELETE CASCADE,
  provider provider_kind NOT NULL,
  window_start timestamptz NOT NULL DEFAULT now(),
  attempts integer NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, provider)
);

-- UploadThing objects. Display uses /api/media/{id}; the CDN object itself is public-read.
CREATE TABLE IF NOT EXISTS media_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE,
  connection_id uuid REFERENCES provider_connections (id) ON DELETE SET NULL,
  kind media_kind NOT NULL,
  provider_file_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, provider_file_key)
);

CREATE INDEX IF NOT EXISTS media_assets_user_id_idx ON media_assets (user_id);
CREATE INDEX IF NOT EXISTS media_assets_connection_id_idx
  ON media_assets (connection_id);

CREATE TABLE IF NOT EXISTS upload_intents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE,
  connection_id uuid REFERENCES provider_connections (id) ON DELETE SET NULL,
  endpoint text NOT NULL,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  media_asset_id uuid REFERENCES media_assets (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS upload_intents_user_id_idx ON upload_intents (user_id);
CREATE INDEX IF NOT EXISTS upload_intents_expires_at_idx ON upload_intents (expires_at);

CREATE TABLE IF NOT EXISTS garments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  image_url text NOT NULL,
  uploadthing_key text,
  media_asset_id uuid REFERENCES media_assets (id) ON DELETE SET NULL,
  category garment_category NOT NULL,
  color text,
  is_favorite boolean NOT NULL DEFAULT false,
  name text,
  notes text,
  description text NOT NULL DEFAULT '',
  -- Set when the Wearer retires (hides) the piece; NULL = active Closet.
  -- Retiring is not deleting: the row, photo, and past Outfits stay.
  retired_at timestamptz,
  -- Wearer flags that keep a piece out of Try something new; NULL = off.
  -- "Never suggest this" and "Mark for retirement" (not the same as retired_at).
  never_suggest_at timestamptz,
  retire_marked_at timestamptz,
  -- Better Auth "user".id of the owning Wearer.
  user_id text NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS garments_created_at_idx ON garments (created_at DESC);
CREATE INDEX IF NOT EXISTS garments_category_idx ON garments (category);
CREATE INDEX IF NOT EXISTS garments_color_idx ON garments (color);
CREATE INDEX IF NOT EXISTS garments_is_favorite_idx ON garments (is_favorite) WHERE is_favorite = true;
CREATE INDEX IF NOT EXISTS garments_user_id_idx ON garments (user_id);
CREATE INDEX IF NOT EXISTS garments_media_asset_id_idx ON garments (media_asset_id);
CREATE UNIQUE INDEX IF NOT EXISTS garments_user_media_asset_uidx
  ON garments (user_id, media_asset_id)
  WHERE media_asset_id IS NOT NULL;

-- Wearer photo per account for try-on heroes.
CREATE TABLE IF NOT EXISTS wearer_profile (
  user_id text PRIMARY KEY REFERENCES "user" ("id") ON DELETE CASCADE,
  image_url text NOT NULL,
  uploadthing_key text,
  media_asset_id uuid REFERENCES media_assets (id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE wearer_profile IS 'Per-account body/reference photo for try-on hero composites.';

CREATE TABLE IF NOT EXISTS wearer_preferences (
  user_id text PRIMARY KEY REFERENCES "user" ("id") ON DELETE CASCADE,
  location text,
  -- Days before Plan my week may suggest a worn Outfit again; 0 = off.
  repeat_window_days integer NOT NULL DEFAULT 7
    CONSTRAINT wearer_preferences_repeat_window_days_check
    CHECK (repeat_window_days BETWEEN 0 AND 30),
  updated_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE wearer_preferences IS 'Per-account home-base city for weather-aware planning (empty falls back to New York, NY) and the Outfit repeat window.';

-- Outfit: unique garment-set recipe (Closet → Outfits). Days live in outfit_wears.
CREATE TABLE IF NOT EXISTS outfits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  image_url text,
  -- Denormalized last-worn date (latest confirmed outfit_wears.worn_on);
  -- NULL until the Wearer taps "Wore this".
  worn_on date,
  occasion outfit_occasion NOT NULL DEFAULT 'casual',
  name text,
  -- Sorted unique garment UUID string; same clothes = same Outfit (per user).
  garment_set_key text,
  user_id text NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS outfits_worn_on_idx ON outfits (worn_on DESC);
CREATE INDEX IF NOT EXISTS outfits_occasion_idx ON outfits (occasion);
CREATE INDEX IF NOT EXISTS outfits_user_id_idx ON outfits (user_id);
CREATE UNIQUE INDEX IF NOT EXISTS outfits_user_garment_set_key_uidx
  ON outfits (user_id, garment_set_key)
  WHERE garment_set_key IS NOT NULL AND garment_set_key <> '';

-- Each row = one garment used in that outfit (many garments per outfit).
CREATE TABLE IF NOT EXISTS outfit_garments (
  outfit_id uuid NOT NULL REFERENCES outfits (id) ON DELETE CASCADE,
  garment_id uuid NOT NULL REFERENCES garments (id) ON DELETE RESTRICT,
  sort_order int NOT NULL DEFAULT 0,
  PRIMARY KEY (outfit_id, garment_id)
);

CREATE INDEX IF NOT EXISTS outfit_garments_garment_idx ON outfit_garments (garment_id);
CREATE INDEX IF NOT EXISTS outfit_garments_outfit_sort_idx ON outfit_garments (outfit_id, sort_order);

-- Day a Wearer committed an Outfit (one Outfit identity, many wear dates).
-- Composite FK keeps wear.user_id aligned with the parent outfit owner.
CREATE UNIQUE INDEX IF NOT EXISTS outfits_id_user_uidx ON outfits (id, user_id);

CREATE TABLE IF NOT EXISTS outfit_wears (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  outfit_id uuid NOT NULL,
  user_id text NOT NULL,
  worn_on date NOT NULL,
  -- "Wore this" tap. NULL = committed to the day but not confirmed worn.
  worn_confirmed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, worn_on),
  FOREIGN KEY (outfit_id, user_id) REFERENCES outfits (id, user_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS outfit_wears_outfit_idx ON outfit_wears (outfit_id);
CREATE INDEX IF NOT EXISTS outfit_wears_worn_on_idx ON outfit_wears (worn_on DESC);
CREATE INDEX IF NOT EXISTS outfit_wears_user_id_idx ON outfit_wears (user_id);
-- Guarded: a database from before worn_confirmed_at gets the column and this
-- index from db/migrations/2026-11-09-outfit-repeat-guard.sql, which runs after
-- this file.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = current_schema()
      AND table_name = 'outfit_wears'
      AND column_name = 'worn_confirmed_at'
  ) THEN
    CREATE INDEX IF NOT EXISTS outfit_wears_user_confirmed_idx
      ON outfit_wears (user_id, worn_on DESC)
      WHERE worn_confirmed_at IS NOT NULL;
  END IF;
END $$;

-- Thumbs up / down on a whole outfit. One row per Wearer and garment set, so
-- a Fit, a Generator option, and a committed Outfit with the same pieces share
-- one rating. garment_set_key is lib/outfits/garment-set-key.ts (sorted,
-- lowercased, comma-joined ids); garment_ids keeps the same ids for steering
-- and the Settings list. A row whose piece was later deleted can never match
-- a look again and is shown as such in Settings.
CREATE TABLE IF NOT EXISTS outfit_ratings (
  user_id text NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE,
  garment_set_key text NOT NULL
    CONSTRAINT outfit_ratings_garment_set_key_check
    CHECK (garment_set_key <> ''),
  garment_ids uuid[] NOT NULL
    CONSTRAINT outfit_ratings_garment_ids_check
    CHECK (cardinality(garment_ids) > 0),
  rating text NOT NULL
    CONSTRAINT outfit_ratings_rating_check
    CHECK (rating IN ('like', 'dislike')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, garment_set_key)
);

CREATE INDEX IF NOT EXISTS outfit_ratings_user_updated_idx
  ON outfit_ratings (user_id, updated_at DESC);

COMMENT ON TABLE outfit_ratings IS 'Per-Wearer like/dislike of a whole outfit, keyed by garment set. Dislikes are never generated again; likes steer the Generator and Plan my week.';

-- Weekly AI plan: step 1 (structured looks) + a hero image per day.
CREATE TABLE IF NOT EXISTS weekly_outfit_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  week_start date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  step1_raw jsonb,
  status weekly_plan_status NOT NULL DEFAULT 'draft',
  error_message text,
  user_id text NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE,
  UNIQUE (user_id, week_start)
);

CREATE INDEX IF NOT EXISTS weekly_outfit_plans_week_start_idx ON weekly_outfit_plans (week_start DESC);
CREATE INDEX IF NOT EXISTS weekly_outfit_plans_user_id_idx ON weekly_outfit_plans (user_id);

-- Lease so only one "Plan my week" run per (user, week) pays for Gemini.
CREATE TABLE IF NOT EXISTS weekly_plan_claims (
  user_id text NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE,
  week_start date NOT NULL,
  token uuid NOT NULL,
  expires_at timestamptz NOT NULL,
  PRIMARY KEY (user_id, week_start)
);

CREATE TABLE IF NOT EXISTS weekly_plan_looks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id uuid NOT NULL REFERENCES weekly_outfit_plans (id) ON DELETE CASCADE,
  sort_order int NOT NULL,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  tags jsonb NOT NULL DEFAULT '[]'::jsonb,
  garment_ids uuid[] NOT NULL DEFAULT '{}',
  hero_image_url text,
  UNIQUE (plan_id, sort_order)
);

CREATE INDEX IF NOT EXISTS weekly_plan_looks_plan_sort_idx ON weekly_plan_looks (plan_id, sort_order);

COMMENT ON TYPE garment_category IS 'tops | bottoms | shoes | outerwear | accessories';
COMMENT ON TYPE outfit_occasion IS 'everyday | casual | business | evening | office | gala';
COMMENT ON TYPE weekly_plan_status IS 'draft | completed | failed';
COMMENT ON TYPE provider_kind IS 'External services that may use platform env credentials or per-Wearer BYOK.';
COMMENT ON TYPE credential_source IS 'platform_env for the sole owner; user_byok for admitted Wearers.';
COMMENT ON TABLE wearer_invitations IS 'Owner-issued, one-time expiring email invites that bind an authenticated Wearer id.';
COMMENT ON TABLE wearer_memberships IS 'Invite-gated product admission and provider funding policy.';
COMMENT ON TABLE provider_connections IS 'Logical provider account/app; media_assets.connection_id is UploadThing provenance.';
COMMENT ON TABLE provider_credentials IS 'Write-only encrypted BYOK credentials; master keys stay outside Neon. Disconnect deletes the row.';
COMMENT ON TABLE provider_validation_attempts IS 'Fixed-window count of BYOK key validations per Wearer, so Settings cannot be used as a key oracle.';
COMMENT ON TABLE media_assets IS 'Owned UploadThing file identity. Browser reads go through /api/media/{id}.';
COMMENT ON TABLE upload_intents IS 'Server-issued upload slots consumed by onUploadComplete; client mutations use media ids.';
COMMENT ON COLUMN garments.color IS 'Free text: e.g. hex #1a1c1b or name "navy".';
COMMENT ON COLUMN garments.description IS 'Stylist-facing text for AI outfit selection (closet catalog).';
COMMENT ON TABLE garments IS 'Clothing pieces; category enum; is_favorite for closet highlights.';
COMMENT ON TABLE outfits IS 'Unique garment-set look in Closet → Outfits; worn_on is last worn; days in outfit_wears.';
COMMENT ON COLUMN outfits.garment_set_key IS 'Sorted unique garment UUIDs; Closet Outfits uniqueness key.';
COMMENT ON COLUMN outfits.worn_on IS 'Denormalized last-worn date (max confirmed outfit_wears.worn_on); NULL if never confirmed worn.';
COMMENT ON TABLE outfit_garments IS 'Links outfits to every garment in the look (required usage: insert one row per piece).';
COMMENT ON TABLE outfit_wears IS 'Day assignment of a shared Outfit (one per calendar day); worn_confirmed_at marks it actually worn.';
COMMENT ON TABLE weekly_outfit_plans IS 'One row per calendar week (week_start = Sunday); AI weekly outfit pipeline. Monday cron deletes plans older than the current week.';
COMMENT ON TABLE weekly_plan_looks IS 'Rows per plan (sort_order 0–6 = Sunday–Saturday); garment_ids from step 1; hero_image_url is an owned /api/media path.';
