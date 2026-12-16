ALTER TABLE "duel_matches"
  ADD COLUMN "scoring_version" INTEGER NOT NULL DEFAULT 1 CHECK ("scoring_version" IN (1, 2)),
  ADD COLUMN "rated_at" TIMESTAMPTZ(6);
ALTER TABLE "duel_matches" ALTER COLUMN "scoring_version" SET DEFAULT 2;

CREATE INDEX "duel_matches_pending_rating_idx" ON "duel_matches" ("active_until", "id")
  WHERE "room_code" IS NULL AND "scoring_version" = 2 AND "rated_at" IS NULL;

ALTER TABLE "duel_players"
  ADD COLUMN "daily_fish" INTEGER NOT NULL DEFAULT 0 CHECK ("daily_fish" BETWEEN 0 AND 7),
  ADD COLUMN "rating_after" INTEGER,
  ADD COLUMN "rating_delta" INTEGER,
  ADD CHECK (("rating_after" IS NULL) = ("rating_delta" IS NULL));

CREATE TABLE "duel_ratings" (
  "user_id" UUID NOT NULL PRIMARY KEY REFERENCES "users"("id") ON DELETE CASCADE,
  "rating" INTEGER NOT NULL DEFAULT 1000,
  "matches" INTEGER NOT NULL DEFAULT 0 CHECK ("matches" >= 0)
);
CREATE INDEX "duel_ratings_rating_user_id_idx" ON "duel_ratings" ("rating", "user_id");

CREATE INDEX "fish_entries_diligence_day_idx" ON "fish_entries" ("reference_id", "user_id")
  WHERE "entry_type" = 'DAILY_STREAK';
