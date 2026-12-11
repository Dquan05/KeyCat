ALTER TABLE "template_reviews"
ADD COLUMN "reviewer_id" UUID,
ADD COLUMN "reason" VARCHAR(500),
ADD COLUMN "reviewed_at" TIMESTAMPTZ(6),
ADD CONSTRAINT "template_reviews_reviewer_id_fkey"
FOREIGN KEY ("reviewer_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
ADD CONSTRAINT "template_reviews_decision_metadata_check" CHECK (
  ("status" = 'PENDING_REVIEW' AND "reviewer_id" IS NULL AND "reviewed_at" IS NULL AND "reason" IS NULL)
  OR ("status" = 'APPROVED' AND "reviewer_id" IS NOT NULL AND "reviewed_at" IS NOT NULL)
  OR ("status" = 'REJECTED' AND "reviewer_id" IS NOT NULL AND "reviewed_at" IS NOT NULL AND NULLIF(btrim("reason"), '') IS NOT NULL)
);
