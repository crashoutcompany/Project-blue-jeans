-- "Try something new" piece actions. `pnpm db:migrate` runs this file in a
-- transaction; to apply it by hand use `psql --single-transaction -f`.
-- db/schema.sql already has these columns for fresh databases.
--
-- garments.never_suggest_at: set by "Never suggest this". The piece is left out
-- of Try something new; it stays in the Closet.
-- garments.retire_marked_at: set by "Mark for retirement". The piece is flagged
-- in the Closet and left out of Try something new. It is not retired (hidden):
-- that stays retired_at.
-- NULL means the flag is off. Undo either from the piece in the Closet.
--
-- Only adds two nullable columns, so it is safe to re-run and needs no index,
-- constraint, or NOT NULL user_id.

ALTER TABLE garments
  ADD COLUMN IF NOT EXISTS never_suggest_at timestamptz;

ALTER TABLE garments
  ADD COLUMN IF NOT EXISTS retire_marked_at timestamptz;
