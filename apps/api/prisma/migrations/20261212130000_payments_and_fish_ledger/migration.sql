BEGIN;
ALTER TABLE users ADD COLUMN pro_until timestamptz(6);
ALTER TABLE shop_items ADD COLUMN requires_pro boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT shop_items_pro_price_check CHECK (NOT requires_pro OR price > 0);
ALTER TABLE fish_entries ADD COLUMN entry_type varchar(24), ADD COLUMN reference_id varchar(80);
UPDATE fish_entries SET
  entry_type = CASE WHEN lesson_id IS NOT NULL THEN 'LESSON_PASS' ELSE 'SHOP_REDEEM' END,
  reference_id = COALESCE(lesson_id::text, avatar_key);
ALTER TABLE fish_entries
  ALTER COLUMN entry_type SET NOT NULL, ALTER COLUMN reference_id SET NOT NULL,
  DROP CONSTRAINT fish_entries_kind,
  ADD CONSTRAINT fish_entries_kind CHECK (
    (entry_type = 'LESSON_PASS' AND delta > 0 AND lesson_id IS NOT NULL AND attempt_id IS NOT NULL
      AND avatar_key IS NULL AND reference_id = lesson_id::text)
    OR (entry_type = 'SHOP_REDEEM' AND delta < 0 AND lesson_id IS NULL AND attempt_id IS NULL
      AND avatar_key IS NOT NULL AND reference_id = avatar_key)
    OR (entry_type IN ('DAILY_STREAK', 'PAYMENT_TOPUP', 'REFUND', 'ADMIN_GRANT') AND delta > 0
      AND lesson_id IS NULL AND attempt_id IS NULL AND avatar_key IS NULL)
  );
CREATE UNIQUE INDEX fish_entries_user_id_entry_type_reference_id_key ON fish_entries(user_id, entry_type, reference_id);
CREATE INDEX fish_entries_user_id_created_at_id_idx ON fish_entries(user_id, created_at DESC, id DESC);

CREATE TABLE payment_packages (
  key varchar(40) PRIMARY KEY,
  title varchar(120) NOT NULL,
  amount integer NOT NULL CHECK (amount > 0),
  fish integer NOT NULL DEFAULT 0 CHECK (fish >= 0),
  pro_days integer NOT NULL DEFAULT 0 CHECK (pro_days >= 0),
  active boolean NOT NULL DEFAULT false,
  sandbox boolean NOT NULL DEFAULT false,
  CHECK (fish > 0 OR pro_days > 0)
);

INSERT INTO payment_packages(key, title, amount, fish, pro_days, active, sandbox) VALUES
  ('demo-fish', '100 Cá · Sandbox', 10000, 100, 0, true, true),
  ('demo-pro', 'KeyCat Pro · Sandbox', 50000, 0, 30, true, true);

CREATE TABLE payment_orders (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  package_key varchar(40) NOT NULL REFERENCES payment_packages(key) ON DELETE RESTRICT ON UPDATE CASCADE,
  request_key uuid NOT NULL,
  code serial UNIQUE,
  provider varchar(10) NOT NULL CHECK (provider IN ('payos', 'sandbox')),
  provider_link varchar(100) UNIQUE,
  checkout_url varchar(2048),
  amount integer NOT NULL CHECK (amount > 0),
  fish integer NOT NULL CHECK (fish >= 0),
  pro_days integer NOT NULL CHECK (pro_days >= 0),
  status varchar(12) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','PAID','EXPIRED','CANCELLED')),
  expires_at timestamptz(6) NOT NULL,
  paid_at timestamptz(6),
  created_at timestamptz(6) NOT NULL DEFAULT now(),
  CHECK ((status = 'PAID') = (paid_at IS NOT NULL)),
  UNIQUE(user_id, request_key)
);
CREATE INDEX payment_orders_created_at_id_idx ON payment_orders(created_at DESC, id DESC);
CREATE TABLE payment_webhook_events (
  provider varchar(10) NOT NULL,
  provider_event_id varchar(128) NOT NULL,
  order_id uuid NOT NULL REFERENCES payment_orders(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  received_at timestamptz(6) NOT NULL DEFAULT now(),
  PRIMARY KEY(provider, provider_event_id)
);
COMMIT;
