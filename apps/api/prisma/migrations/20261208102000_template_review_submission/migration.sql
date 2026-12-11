CREATE TYPE "template_review_status" AS ENUM ('PENDING_REVIEW', 'APPROVED', 'REJECTED');

CREATE TABLE "template_reviews" (
    "id" UUID NOT NULL,
    "target_id" UUID NOT NULL,
    "content_version_id" UUID NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "status" "template_review_status" NOT NULL DEFAULT 'PENDING_REVIEW',
    "submitted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "template_reviews_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "template_reviews_target_id_fkey" FOREIGN KEY ("target_id") REFERENCES "practice_targets"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "template_reviews_content_version_id_target_id_fkey" FOREIGN KEY ("content_version_id", "target_id") REFERENCES "content_versions"("id", "target_id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "template_reviews_status_submitted_at_id_idx" ON "template_reviews"("status", "submitted_at", "id");
CREATE UNIQUE INDEX "template_reviews_one_pending_per_target_idx" ON "template_reviews"("target_id") WHERE "status" = 'PENDING_REVIEW';
