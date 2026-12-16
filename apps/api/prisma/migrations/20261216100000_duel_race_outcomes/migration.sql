ALTER TABLE duel_matches ADD COLUMN race_decided boolean NOT NULL DEFAULT false;
ALTER TABLE duel_players ADD COLUMN forfeit_rank integer
  CHECK (forfeit_rank IS NULL OR (forfeit_rank BETWEEN 2 AND 6 AND finished_at IS NULL));
