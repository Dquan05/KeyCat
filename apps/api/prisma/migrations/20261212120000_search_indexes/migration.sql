BEGIN;
CREATE EXTENSION IF NOT EXISTS unaccent;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Resolve both supported layouts: local PostgreSQL and managed extensions schema.
SET LOCAL search_path TO public, extensions;
CREATE FUNCTION public.keycat_search_normalize(value text)
RETURNS text LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
SET search_path = public, extensions
AS $$ SELECT lower(unaccent('unaccent'::regdictionary, value)) $$;

CREATE INDEX lessons_title_trgm_idx ON lessons USING gin (public.keycat_search_normalize(title) gin_trgm_ops);
CREATE INDEX custom_templates_title_trgm_idx ON custom_templates USING gin (public.keycat_search_normalize(title) gin_trgm_ops);
CREATE INDEX template_reviews_title_trgm_idx ON template_reviews USING gin (public.keycat_search_normalize(title) gin_trgm_ops);
CREATE INDEX users_username_trgm_idx ON users USING gin (public.keycat_search_normalize(username) gin_trgm_ops);
CREATE INDEX users_display_name_trgm_idx ON users USING gin (public.keycat_search_normalize(display_name) gin_trgm_ops);
CREATE INDEX users_email_trgm_idx ON users USING gin (public.keycat_search_normalize(email) gin_trgm_ops);

CREATE INDEX practice_results_ranking_time_idx ON practice_results (finalized_at DESC)
WHERE verified AND eligible_for_ranking;
CREATE INDEX practice_results_ranking_speed_group_idx ON practice_results ((metric_json->>'comparisonGroup'), finalized_at DESC)
WHERE verified AND eligible_for_ranking AND effective_wpm IS NOT NULL;
COMMIT;
