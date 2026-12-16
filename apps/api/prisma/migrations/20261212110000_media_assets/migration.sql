CREATE TABLE media_assets (
  id uuid PRIMARY KEY,
  storage varchar(8) NOT NULL CHECK (storage IN ('local', 's3')),
  bytes integer NOT NULL CHECK (bytes > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE INDEX media_assets_created_at_idx ON media_assets (created_at);
