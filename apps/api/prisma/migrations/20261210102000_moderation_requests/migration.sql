ALTER TABLE "users" ADD COLUMN "status_before_deletion" "account_status";
ALTER TABLE "users" ADD CONSTRAINT "users_previous_status_check"
  CHECK ("status_before_deletion" IS NULL OR
    ("status" = 'DELETED' AND "status_before_deletion" IN ('ACTIVE', 'SUSPENDED')));

CREATE TYPE "moderation_request_kind" AS ENUM ('ACCOUNT_HIDE', 'TEMPLATE_HIDE');
CREATE TYPE "moderation_request_status" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN');

CREATE TABLE "moderation_requests" (
  "id" uuid PRIMARY KEY,
  "kind" "moderation_request_kind" NOT NULL,
  "status" "moderation_request_status" NOT NULL DEFAULT 'PENDING',
  "requester_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "template_id" uuid REFERENCES "custom_templates"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "content_version_id" uuid REFERENCES "content_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "reviewer_id" uuid REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "reason" varchar(500) NOT NULL,
  "decision_reason" varchar(500),
  "created_at" timestamptz(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "resolved_at" timestamptz(6),
  CONSTRAINT "moderation_requests_target_check" CHECK (
    ("kind" = 'ACCOUNT_HIDE' AND "template_id" IS NULL AND "content_version_id" IS NULL)
    OR ("kind" = 'TEMPLATE_HIDE' AND "template_id" IS NOT NULL AND "content_version_id" IS NOT NULL)
  )
);
CREATE INDEX "moderation_requests_owner_idx"
  ON "moderation_requests"("requester_id", "kind", "template_id", "created_at", "id");
CREATE INDEX "moderation_requests_queue_idx"
  ON "moderation_requests"("status", "created_at", "id");
CREATE UNIQUE INDEX "moderation_requests_pending_account"
  ON "moderation_requests"("requester_id") WHERE "kind" = 'ACCOUNT_HIDE' AND "status" = 'PENDING';
CREATE UNIQUE INDEX "moderation_requests_pending_template"
  ON "moderation_requests"("template_id") WHERE "kind" = 'TEMPLATE_HIDE' AND "status" = 'PENDING';
