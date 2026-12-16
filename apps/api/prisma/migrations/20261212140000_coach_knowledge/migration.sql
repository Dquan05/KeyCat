BEGIN;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'vector') THEN
    CREATE EXTENSION IF NOT EXISTS vector;
  END IF;
END
$$;

CREATE TABLE knowledge_documents (
  id uuid PRIMARY KEY,
  title varchar(160) NOT NULL,
  locale varchar(2) NOT NULL CHECK (locale IN ('vi','en')),
  topic varchar(20) NOT NULL,
  active boolean NOT NULL DEFAULT true,
  updated_at timestamptz(6) NOT NULL DEFAULT now()
);
CREATE TABLE knowledge_chunks (
  id uuid PRIMARY KEY,
  document_id uuid NOT NULL REFERENCES knowledge_documents(id) ON DELETE CASCADE,
  position integer NOT NULL,
  excerpt text NOT NULL,
  embedding real[],
  embedding_model varchar(100),
  terms tsvector GENERATED ALWAYS AS (to_tsvector('simple', excerpt)) STORED,
  CHECK (embedding IS NULL OR cardinality(embedding) = 768),
  UNIQUE(document_id, position)
);
CREATE INDEX knowledge_chunks_terms_idx ON knowledge_chunks USING gin (terms);
CREATE INDEX knowledge_documents_locale_topic_idx ON knowledge_documents(locale, topic) WHERE active;

CREATE TABLE assessment_coach_cache (
  fingerprint varchar(64) PRIMARY KEY,
  response jsonb NOT NULL,
  created_at timestamptz(6) NOT NULL DEFAULT now()
);
CREATE INDEX assessment_coach_cache_created_at_idx ON assessment_coach_cache(created_at);

INSERT INTO knowledge_documents (id, title, locale, topic) VALUES
 ('4fe4f534-433e-4b20-a9ce-2d5acd818b8d', 'Tư thế và hàng phím cơ sở', 'vi', 'home'),
 ('4fe4f534-433e-4b20-a9ce-2d5acd818b8e', 'Posture and the home row', 'en', 'home'),
 ('4fe4f534-433e-4b20-a9ce-2d5acd818b8f', 'Luyện độ chính xác', 'vi', 'accuracy'),
 ('4fe4f534-433e-4b20-a9ce-2d5acd818b90', 'Practising accuracy', 'en', 'accuracy');
INSERT INTO knowledge_chunks (id, document_id, position, excerpt) VALUES
 ('4fe4f534-433e-4b20-a9ce-2d5acd818b91','4fe4f534-433e-4b20-a9ce-2d5acd818b8d',0,
  'Đặt hai ngón trỏ lên F và J. Giữ cổ tay thẳng và thả lỏng vai. Sau mỗi lần với lên hàng trên hoặc xuống hàng dưới, đưa ngón tay về vị trí gốc.'),
 ('4fe4f534-433e-4b20-a9ce-2d5acd818b92','4fe4f534-433e-4b20-a9ce-2d5acd818b8e',0,
  'Rest your index fingers on F and J. Keep wrists straight and shoulders relaxed. Return each finger to its home position after reaching for another row.'),
 ('4fe4f534-433e-4b20-a9ce-2d5acd818b93','4fe4f534-433e-4b20-a9ce-2d5acd818b8f',0,
  'Giảm nhịp gõ và tập từng cặp phím thường nhầm. Tăng tốc từ từ sau hai lượt đều tay, ít lỗi. Nghỉ ngắn khi tay căng hoặc cổ tay khó chịu.'),
 ('4fe4f534-433e-4b20-a9ce-2d5acd818b94','4fe4f534-433e-4b20-a9ce-2d5acd818b90',0,
  'Slow down and practise pairs of keys you often confuse. Increase speed gradually after two steady rounds with few errors. Take short breaks if your hands feel tense.');
COMMIT;
