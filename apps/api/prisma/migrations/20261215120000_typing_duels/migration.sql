CREATE TABLE "duel_matches" (
    "id" UUID NOT NULL PRIMARY KEY,
    "room_code" VARCHAR(10) UNIQUE,
    "capacity" INTEGER NOT NULL CHECK ("capacity" BETWEEN 2 AND 6),
    "round_count" INTEGER NOT NULL CHECK ("round_count" BETWEEN 1 AND 5),
    "duration_seconds" INTEGER NOT NULL CHECK ("duration_seconds" IN (30, 60, 90, 120)),
    "texts" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "started_at" TIMESTAMPTZ(6),
    "active_until" TIMESTAMPTZ(6) NOT NULL,
    CHECK (("started_at" IS NULL AND cardinality("texts") = 0 AND "room_code" IS NOT NULL)
        OR ("started_at" IS NOT NULL AND cardinality("texts") = "round_count")),
    CHECK ("room_code" IS NOT NULL OR ("capacity" = 2 AND "round_count" = 3 AND "duration_seconds" = 60))
);

CREATE TABLE "duel_players" (
    "match_id" UUID NOT NULL REFERENCES "duel_matches"("id") ON DELETE CASCADE,
    "user_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE RESTRICT,
    "ready" BOOLEAN NOT NULL DEFAULT FALSE,
    "seat" INTEGER NOT NULL CHECK ("seat" > 0),
    PRIMARY KEY ("match_id", "user_id"),
    UNIQUE ("match_id", "seat")
);
CREATE INDEX "duel_players_user_id_idx" ON "duel_players"("user_id");

CREATE TABLE "duel_scores" (
    "match_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "round" INTEGER NOT NULL CHECK ("round" BETWEEN 1 AND 5),
    "correct" INTEGER NOT NULL CHECK ("correct" >= 0),
    "accuracy" INTEGER NOT NULL CHECK ("accuracy" BETWEEN 0 AND 10000),
    PRIMARY KEY ("match_id", "user_id", "round"),
    FOREIGN KEY ("match_id", "user_id") REFERENCES "duel_players"("match_id", "user_id") ON DELETE CASCADE
);

CREATE TABLE "duel_queue" (
    "user_id" UUID NOT NULL PRIMARY KEY REFERENCES "users"("id") ON DELETE CASCADE,
    "queued_at" TIMESTAMPTZ(6) NOT NULL
);
CREATE INDEX "duel_queue_queued_at_idx" ON "duel_queue"("queued_at");
