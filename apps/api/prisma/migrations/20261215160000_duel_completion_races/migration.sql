ALTER TABLE duel_matches ADD COLUMN language varchar(2) CHECK (language IN ('vi', 'en')),
  ADD COLUMN difficulties text[] NOT NULL DEFAULT ARRAY[]::text[],
  ADD CHECK (language IS NULL OR (started_at IS NULL AND cardinality(difficulties) = 0)
    OR cardinality(difficulties) = round_count);
ALTER TABLE duel_players ADD COLUMN finished_at timestamptz(6);
ALTER TABLE duel_scores ADD COLUMN completed_at timestamptz(6);
ALTER TABLE duel_queue ADD COLUMN language varchar(2) CHECK (language IN ('vi', 'en'));

CREATE TABLE duel_race_ratings (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  language varchar(2) NOT NULL CHECK (language IN ('vi', 'en')),
  rating integer NOT NULL DEFAULT 1000,
  matches integer NOT NULL DEFAULT 0 CHECK (matches >= 0),
  PRIMARY KEY (user_id, language)
);
CREATE INDEX duel_race_ratings_language_rating_user_id_idx ON duel_race_ratings (language, rating, user_id);

CREATE TABLE duel_banks (
  language varchar(2) NOT NULL CHECK (language IN ('vi', 'en')),
  difficulty varchar(8) NOT NULL CHECK (difficulty IN ('easy', 'medium', 'hard')),
  entries text[] NOT NULL CHECK (cardinality(entries) > 0),
  revision integer NOT NULL DEFAULT 1,
  PRIMARY KEY (language, difficulty)
);

ALTER TABLE fish_entries ADD CONSTRAINT fish_entries_race_kind CHECK (
  entry_type <> 'DUEL_COMPLETION' OR (delta = 2 AND reference_id ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'));
ALTER TABLE fish_entries DROP CONSTRAINT fish_entries_kind,
  ADD CONSTRAINT fish_entries_kind CHECK (
    (entry_type = 'LESSON_PASS' AND delta > 0 AND lesson_id IS NOT NULL AND attempt_id IS NOT NULL
      AND avatar_key IS NULL AND reference_id = lesson_id::text)
    OR (entry_type = 'SHOP_REDEEM' AND delta < 0 AND lesson_id IS NULL AND attempt_id IS NULL
      AND avatar_key IS NOT NULL AND reference_id = avatar_key)
    OR (entry_type IN ('DAILY_STREAK','SPEED_RECORD','PAYMENT_TOPUP','REFUND','ADMIN_GRANT','DUEL_COMPLETION')
      AND delta > 0 AND lesson_id IS NULL AND attempt_id IS NULL AND avatar_key IS NULL)
  );

CREATE INDEX lesson_study_attempts_user_idx ON practice_attempts (user_id, id)
  WHERE status = 'COMPLETED' AND mode = 'LESSON';
