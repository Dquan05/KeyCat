CREATE TABLE "fish_wallets" (
    "user_id" UUID NOT NULL,
    "balance" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "fish_wallets_pkey" PRIMARY KEY ("user_id"),
    CONSTRAINT "fish_wallets_nonnegative" CHECK ("balance" >= 0),
    CONSTRAINT "fish_wallets_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "fish_entries" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "delta" INTEGER NOT NULL,
    "lesson_id" UUID,
    "attempt_id" UUID,
    "avatar_key" VARCHAR(40),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "fish_entries_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "fish_entries_kind" CHECK (
        ("delta" > 0 AND "lesson_id" IS NOT NULL AND "attempt_id" IS NOT NULL AND "avatar_key" IS NULL)
        OR ("delta" < 0 AND "lesson_id" IS NULL AND "attempt_id" IS NULL AND "avatar_key" IS NOT NULL)
    ),
    CONSTRAINT "fish_entries_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "fish_entries_attempt_id_key" ON "fish_entries"("attempt_id");
CREATE UNIQUE INDEX "fish_entries_user_id_lesson_id_key" ON "fish_entries"("user_id", "lesson_id");
CREATE UNIQUE INDEX "fish_entries_user_id_avatar_key_key" ON "fish_entries"("user_id", "avatar_key");
