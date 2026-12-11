-- Seed a disposable QA database after the curriculum and Speed configs.
BEGIN;

INSERT INTO users (id, email, username, password_hash, email_verified_at, updated_at)
SELECT md5('qa-perf-user-' || number)::uuid, 'qa-perf-' || number || '@example.test',
       'qa_perf_' || number, admin.password_hash, now(), now()
FROM generate_series(1, 90) AS number
CROSS JOIN (SELECT password_hash FROM users WHERE email = 'qa-admin@example.test') AS admin
ON CONFLICT (id) DO UPDATE SET password_hash = EXCLUDED.password_hash;

INSERT INTO custom_templates (id, creator_id, title, type, visibility, status, updated_at)
SELECT md5('qa-perf-template-' || number)::uuid, md5('qa-perf-user-' || number)::uuid,
       'QA performance template ' || number, 'TEXT', 'PUBLIC', 'APPROVED_PUBLISHED', now()
FROM generate_series(1, 30) AS number
ON CONFLICT (id) DO NOTHING;

INSERT INTO practice_targets (id, kind, custom_template_id, updated_at)
SELECT md5('qa-perf-target-' || template.id)::uuid, 'CUSTOM_TEMPLATE', template.id, now()
FROM custom_templates template
WHERE template.title LIKE 'QA performance template %'
ON CONFLICT (id) DO NOTHING;

INSERT INTO content_versions (id, target_id, version_no, content_kind, content_text, config_json, content_hash, published_at)
SELECT md5('qa-perf-version-' || target.id)::uuid, target.id, 1, 'TEXT',
       'Practice typing this synthetic QA passage.', '{}',
       encode(sha256(convert_to('Practice typing this synthetic QA passage.', 'UTF8')), 'hex'), now()
FROM practice_targets target
JOIN custom_templates template ON template.id = target.custom_template_id
WHERE template.title LIKE 'QA performance template %'
ON CONFLICT (id) DO NOTHING;

UPDATE practice_targets target
SET current_content_version_id = version.id, published_template_version_id = version.id
FROM content_versions version
WHERE target.id = version.target_id AND version.id = md5('qa-perf-version-' || target.id)::uuid;

INSERT INTO template_reviews (id, target_id, content_version_id, title, status, reviewer_id, reviewed_at)
SELECT md5('qa-perf-review-' || template.id)::uuid, target.id, target.published_template_version_id,
       template.title, 'APPROVED', admin.id, now()
FROM custom_templates template
JOIN practice_targets target ON target.custom_template_id = template.id
CROSS JOIN (SELECT id FROM users WHERE email = 'qa-admin@example.test') AS admin
WHERE template.title LIKE 'QA performance template %'
ON CONFLICT (id) DO NOTHING;

CREATE TEMP TABLE qa_perf_attempts ON COMMIT DROP AS
SELECT md5('qa-perf-attempt-' || num || '-' || target.id || '-' || turn)::uuid AS id,
       md5('qa-perf-user-' || num)::uuid AS user_id,
       target.id AS target_id, target.current_content_version_id AS version_id,
       CASE target.kind
          WHEN 'LESSON' THEN 'LESSON'
          WHEN 'SPEED_TEST' THEN 'SPEED_TIME'
          ELSE 'TEMPLATE_TEXT'
       END::attempt_mode AS mode,
       CASE target.kind
          WHEN 'LESSON' THEN 'lesson-v1'
          WHEN 'SPEED_TEST' THEN 'speed-v1'
          ELSE 'template-v1'
       END AS scoring_version,
       CASE WHEN target.kind = 'SPEED_TEST' THEN
         jsonb_build_object('comparisonGroup', concat('TIME:60:0:0:', speed.word_pool_version))
       ELSE '{}'::jsonb END AS metric_json,
       template.id AS template_id, num, turn
FROM practice_targets target
LEFT JOIN lessons lesson ON lesson.id = target.lesson_id
LEFT JOIN speed_test_configs speed ON speed.id = target.speed_config_id
LEFT JOIN custom_templates template ON template.id = target.custom_template_id
CROSS JOIN generate_series(1, 90) AS num
CROSS JOIN generate_series(1, 3) AS turn
WHERE (lesson.status = 'PUBLISHED' AND lesson.lesson_type <> 'INTRO')
   OR (speed.status = 'PUBLISHED' AND speed.mode = 'TIME' AND speed.time_limit_sec = 60
       AND NOT speed.punctuation_enabled AND NOT speed.numbers_enabled)
   OR (template.title LIKE 'QA performance template %' AND turn = 1
       AND (num + ascii(right(template.title, 1))) % 6 = 0);

INSERT INTO practice_attempts (id, user_id, target_id, content_version_id, mode, status, config_snapshot,
                               scoring_version, typing_core_version, ended_at, expires_at, updated_at)
SELECT id, user_id, target_id, version_id, mode, 'COMPLETED', '{}', scoring_version,
       'qa-fixture', now(), now() + interval '30 minutes', now()
FROM qa_perf_attempts
ON CONFLICT (id) DO NOTHING;

INSERT INTO practice_results (attempt_id, effective_wpm, first_try_accuracy, duration_ms, score, stars,
                              verified, eligible_for_ranking, metric_json, scoring_version)
SELECT id, 25 + num % 40 + turn, 90 + num % 10, 30000 + turn,
       CASE WHEN mode = 'LESSON' THEN 60 + num % 55 + turn END,
       CASE WHEN mode = 'LESSON' THEN 3 + num % 3 END,
       true, mode <> 'TEMPLATE_TEXT', metric_json, scoring_version
FROM qa_perf_attempts
ON CONFLICT (attempt_id) DO NOTHING;

INSERT INTO template_play_events (attempt_id, event_type, template_id, user_id)
SELECT id, event, template_id, user_id
FROM qa_perf_attempts
CROSS JOIN unnest(ARRAY['STARTED', 'COMPLETED']::template_play_event_type[]) AS event
WHERE template_id IS NOT NULL
ON CONFLICT (attempt_id, event_type) DO NOTHING;

COMMIT;
