ALTER TABLE "practice_targets" ADD COLUMN "published_template_version_id" UUID;

ALTER TABLE "practice_targets" ADD CONSTRAINT "practice_targets_published_template_kind_check"
CHECK ("published_template_version_id" IS NULL OR "kind" = 'CUSTOM_TEMPLATE');

ALTER TABLE "practice_targets" ADD CONSTRAINT "practice_targets_published_template_version_fkey"
FOREIGN KEY ("published_template_version_id", "id") REFERENCES "content_versions"("id", "target_id") ON DELETE RESTRICT;
