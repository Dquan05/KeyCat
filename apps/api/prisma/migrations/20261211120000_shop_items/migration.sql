CREATE TYPE "shop_item_category" AS ENUM ('AVATAR', 'TAPPO', 'PAWS', 'THEME');

CREATE TABLE "shop_items" (
    "id" UUID NOT NULL,
    "key" VARCHAR(40) NOT NULL,
    "category" "shop_item_category" NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "description" VARCHAR(400),
    "price" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "config_json" JSONB NOT NULL DEFAULT '{}'::jsonb,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "shop_items_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "shop_items_price_nonnegative" CHECK ("price" >= 0)
);

CREATE UNIQUE INDEX "shop_items_key_key" ON "shop_items"("key");
CREATE INDEX "shop_items_category_active_sort_order_idx" ON "shop_items"("category", "active", "sort_order");
