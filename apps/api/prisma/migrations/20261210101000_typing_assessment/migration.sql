ALTER TABLE "practice_targets" DROP CONSTRAINT "practice_targets_owner_check";
ALTER TABLE "practice_targets" ADD CONSTRAINT "practice_targets_owner_check" CHECK (
    ("kind" = 'ASSESSMENT' AND num_nonnulls("lesson_id", "speed_config_id", "custom_template_id") = 0)
    OR (
        num_nonnulls("lesson_id", "speed_config_id", "custom_template_id") = 1
        AND (("kind" = 'LESSON' AND "lesson_id" IS NOT NULL)
          OR ("kind" = 'SPEED_TEST' AND "speed_config_id" IS NOT NULL)
          OR ("kind" = 'CUSTOM_TEMPLATE' AND "custom_template_id" IS NOT NULL))
    )
);
CREATE UNIQUE INDEX "practice_targets_single_assessment" ON "practice_targets" ("kind") WHERE "kind" = 'ASSESSMENT';
CREATE INDEX "practice_attempts_assessment_expiry" ON "practice_attempts" ("expires_at") WHERE "mode" = 'ASSESSMENT';

CREATE TABLE "typing_assessments" (
    "user_id" UUID PRIMARY KEY REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    "test_version_id" UUID NOT NULL REFERENCES "content_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    "scoring_version" VARCHAR(80) NOT NULL,
    "latest" JSONB NOT NULL,
    "best" JSONB,
    CONSTRAINT "typing_assessments_summary_shape_check"
        CHECK (jsonb_typeof("latest") = 'object' AND ("best" IS NULL OR jsonb_typeof("best") = 'object'))
);

INSERT INTO "practice_targets" ("id", "kind", "updated_at")
VALUES ('6b560dfc-e8dc-4458-902d-f8fc43f03fa1', 'ASSESSMENT', CURRENT_TIMESTAMP);

WITH passage AS (
    SELECT 'At 8:15, Alex packed a blue jacket, six maps, and a cozy quilt. The quick brown fox jumped over the log while we checked Box 42. Keep your eyes on the text, relax your hands, and type each line with care.' AS text
)
INSERT INTO "content_versions" (
    "id", "target_id", "version_no", "content_kind", "content_text",
    "config_json", "content_hash", "source_name", "license", "published_at"
)
SELECT 'ff2ba7f2-4047-4f02-bb25-a6b6edfc5870', '6b560dfc-e8dc-4458-902d-f8fc43f03fa1',
    1, 'TEXT', text, '{}'::jsonb, encode(sha256(convert_to(text, 'UTF8')), 'hex'),
    'ketycat Original', 'CC0-1.0', CURRENT_TIMESTAMP
FROM passage;

UPDATE "practice_targets" SET "current_content_version_id" = 'ff2ba7f2-4047-4f02-bb25-a6b6edfc5870'
WHERE "id" = '6b560dfc-e8dc-4458-902d-f8fc43f03fa1';
