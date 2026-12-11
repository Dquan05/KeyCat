CREATE TABLE "assessment_analysis_receipts" (
  "channel" varchar(8) NOT NULL,
  "actor_id" uuid NOT NULL,
  "key" uuid NOT NULL,
  "day" char(10) NOT NULL,
  "fingerprint" char(64) NOT NULL,
  "created_at" timestamptz(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "assessment_analysis_receipts_pkey" PRIMARY KEY ("channel", "actor_id", "key")
);
CREATE INDEX "assessment_analysis_receipts_channel_day_actor_id_idx"
  ON "assessment_analysis_receipts" ("channel", "day", "actor_id");
CREATE INDEX "assessment_analysis_receipts_created_at_idx"
  ON "assessment_analysis_receipts" ("created_at");

CREATE TABLE "assessment_analysis_traces" (
  "id" uuid PRIMARY KEY,
  "request_id" uuid NOT NULL,
  "channel" varchar(8) NOT NULL,
  "mode" varchar(8) NOT NULL,
  "model" varchar(40) NOT NULL,
  "prompt_version" varchar(40) NOT NULL,
  "source_refs" text[] NOT NULL,
  "duration_ms" integer NOT NULL,
  "status" varchar(24) NOT NULL,
  "created_at" timestamptz(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "assessment_analysis_traces_created_at_idx"
  ON "assessment_analysis_traces" ("created_at");
