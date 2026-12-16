ALTER TABLE users ADD COLUMN online_day date,
  ADD COLUMN online_streak integer NOT NULL DEFAULT 0,
  ADD CHECK ((online_day IS NULL AND online_streak = 0) OR
    (online_day IS NOT NULL AND online_streak > 0));

CREATE TABLE reward_codes (
  id uuid PRIMARY KEY,
  code varchar(40) NOT NULL UNIQUE CHECK (code ~ '^[A-Z0-9][A-Z0-9-]{3,39}$'),
  fish integer NOT NULL CHECK (fish BETWEEN 1 AND 100000),
  max_uses integer NOT NULL CHECK (max_uses BETWEEN 1 AND 1000000),
  used_count integer NOT NULL DEFAULT 0 CHECK (used_count BETWEEN 0 AND max_uses),
  expires_at timestamptz(6) NOT NULL,
  created_at timestamptz(6) NOT NULL DEFAULT now()
);
CREATE INDEX reward_codes_created_at_id_idx ON reward_codes (created_at DESC, id DESC);

ALTER TABLE fish_entries DROP CONSTRAINT fish_entries_kind,
  ADD CONSTRAINT fish_entries_kind CHECK (
    (entry_type = 'LESSON_PASS' AND delta > 0 AND lesson_id IS NOT NULL AND attempt_id IS NOT NULL
      AND avatar_key IS NULL AND reference_id = lesson_id::text)
    OR (entry_type = 'SHOP_REDEEM' AND delta < 0 AND lesson_id IS NULL AND attempt_id IS NULL
      AND avatar_key IS NOT NULL AND reference_id = avatar_key)
    OR (entry_type IN ('DAILY_STREAK','SPEED_RECORD','PAYMENT_TOPUP','REFUND','ADMIN_GRANT','DUEL_COMPLETION','REWARD_CODE')
      AND delta > 0 AND lesson_id IS NULL AND attempt_id IS NULL AND avatar_key IS NULL)
  );
