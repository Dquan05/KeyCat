CREATE INDEX "custom_templates_creator_id_created_at_id_idx"
ON "custom_templates"("creator_id", "created_at" DESC, "id" DESC);
