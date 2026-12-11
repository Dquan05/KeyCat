CREATE TYPE "template_play_event_type" AS ENUM ('STARTED', 'COMPLETED');
CREATE TYPE "template_report_status" AS ENUM ('OPEN', 'REVIEWED', 'CLOSED');

CREATE TABLE "template_play_events" (
    "attempt_id" UUID NOT NULL REFERENCES "practice_attempts"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    "event_type" "template_play_event_type" NOT NULL,
    "template_id" UUID NOT NULL REFERENCES "custom_templates"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    "user_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "template_play_events_pkey" PRIMARY KEY ("attempt_id", "event_type")
);
CREATE INDEX "template_play_events_template_id_event_type_user_id_idx"
ON "template_play_events"("template_id", "event_type", "user_id");

CREATE TABLE "template_reports" (
    "id" UUID NOT NULL PRIMARY KEY,
    "template_id" UUID NOT NULL REFERENCES "custom_templates"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    "content_version_id" UUID NOT NULL REFERENCES "content_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    "reporter_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    "reason_code" VARCHAR(24) NOT NULL CHECK ("reason_code" IN ('ABUSE', 'COPYRIGHT', 'SPAM', 'OTHER')),
    "description" VARCHAR(1000),
    "status" "template_report_status" NOT NULL DEFAULT 'OPEN',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "template_reports_reporter_id_created_at_idx" ON "template_reports"("reporter_id", "created_at");
CREATE INDEX "template_reports_status_created_at_id_idx" ON "template_reports"("status", "created_at", "id");
