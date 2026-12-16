ALTER TABLE fish_entries
  DROP CONSTRAINT fish_entries_kind,
  ADD CONSTRAINT fish_entries_kind CHECK (
    (entry_type = 'LESSON_PASS' AND delta > 0 AND lesson_id IS NOT NULL AND attempt_id IS NOT NULL
      AND avatar_key IS NULL AND reference_id = lesson_id::text)
    OR (entry_type = 'SHOP_REDEEM' AND delta < 0 AND lesson_id IS NULL AND attempt_id IS NULL
      AND avatar_key IS NOT NULL AND reference_id = avatar_key)
    OR (entry_type IN ('DAILY_STREAK','SPEED_RECORD','PAYMENT_TOPUP','REFUND','ADMIN_GRANT') AND delta > 0
      AND lesson_id IS NULL AND attempt_id IS NULL AND avatar_key IS NULL)
  );
