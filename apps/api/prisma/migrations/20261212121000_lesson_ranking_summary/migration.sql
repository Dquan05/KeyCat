BEGIN;
ALTER TABLE lesson_progress
  ADD COLUMN ranking_score integer,
  ADD COLUMN ranking_stars smallint,
  ADD COLUMN best_duration_ms bigint;

WITH best AS (
  SELECT DISTINCT ON (attempt.user_id, target.lesson_id)
    attempt.user_id, target.lesson_id, result.score, result.stars, result.duration_ms
  FROM practice_results result
  JOIN practice_attempts attempt ON attempt.id = result.attempt_id
  JOIN practice_targets target ON target.id = attempt.target_id
  WHERE result.verified AND result.eligible_for_ranking AND result.score IS NOT NULL
    AND result.finalized_at <= CURRENT_TIMESTAMP
    AND attempt.status = 'COMPLETED' AND attempt.mode = 'LESSON' AND target.lesson_id IS NOT NULL
  ORDER BY attempt.user_id, target.lesson_id, result.score DESC, result.stars DESC NULLS LAST,
    result.duration_ms ASC NULLS LAST, attempt.id
)
INSERT INTO lesson_progress (user_id, lesson_id, ranking_score, ranking_stars, best_duration_ms)
SELECT user_id, lesson_id, score, stars, duration_ms FROM best
ON CONFLICT (user_id, lesson_id) DO UPDATE SET
  ranking_score = EXCLUDED.ranking_score,
  ranking_stars = EXCLUDED.ranking_stars,
  best_duration_ms = EXCLUDED.best_duration_ms;
COMMIT;
