CREATE TABLE "products" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"name_ur" text,
	"size" text,
	"unit" text DEFAULT 'kg' NOT NULL,
	"rate" numeric(18, 6),
	"rate_updated_at" timestamp with time zone,
	"is_active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "products_rate_chk" CHECK ("products"."rate" is null or "products"."rate" >= 0),
	CONSTRAINT "products_name_chk" CHECK (length(trim("products"."name")) > 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "products_name_size_once" ON "products" USING btree (lower("name"),lower(coalesce("size", '')));
--> statement-breakpoint
-- The shop's item list, copied from its own website (ittehadiron.vercel.app, "Our Inventory",
-- read 13 Dec 2026): names and sizes only. Rates are left empty on purpose: the website's
-- only prices were dated 10 Jul 2026, so the owner enters today's rates in the app.
-- The website quotes every price per kg, so kg is the starting unit (changeable per item).
INSERT INTO products (id, name, name_ur, size, unit, sort_order) VALUES
  (gen_random_uuid(), 'Angle Iron', 'اینگل آئرن', '1 inch', 'kg', 10),
  (gen_random_uuid(), 'Angle Iron', 'اینگل آئرن', '1¼ inch', 'kg', 20),
  (gen_random_uuid(), 'Angle Iron', 'اینگل آئرن', '1.5 inch', 'kg', 30),
  (gen_random_uuid(), 'Angle Iron', 'اینگل آئرن', '2 inch', 'kg', 40),
  (gen_random_uuid(), 'Angle Iron', 'اینگل آئرن', '3 inch', 'kg', 50),
  (gen_random_uuid(), 'MS Channel', 'چینل', '3 inch', 'kg', 60),
  (gen_random_uuid(), 'MS Channel', 'چینل', '4 inch', 'kg', 70),
  (gen_random_uuid(), 'MS Channel', 'چینل', '5 inch', 'kg', 80),
  (gen_random_uuid(), 'MS Channel', 'چینل', '8 inch (China)', 'kg', 90),
  (gen_random_uuid(), 'MS Channel', 'چینل', '10 inch (China)', 'kg', 100),
  (gen_random_uuid(), 'MS Channel', 'چینل', 'Light Weight', 'kg', 110),
  (gen_random_uuid(), 'MS Channel', 'چینل', 'Heavy Weight', 'kg', 120),
  (gen_random_uuid(), 'I-Beam', 'آئی بیم', NULL, 'kg', 130),
  (gen_random_uuid(), 'H-Beam', 'ایچ بیم', NULL, 'kg', 140),
  (gen_random_uuid(), 'MS Plate', 'پلیٹ', '12mm', 'kg', 150),
  (gen_random_uuid(), 'MS Plate', 'پلیٹ', '14mm', 'kg', 160),
  (gen_random_uuid(), 'MS Plate', 'پلیٹ', '18mm', 'kg', 170),
  (gen_random_uuid(), 'MS Plate', 'پلیٹ', '20mm', 'kg', 180),
  (gen_random_uuid(), 'MS Plate', 'پلیٹ', '22mm', 'kg', 190),
  (gen_random_uuid(), 'MS Plate', 'پلیٹ', '24mm', 'kg', 200),
  (gen_random_uuid(), 'MS Chadar', 'چادر', '1mm', 'kg', 210),
  (gen_random_uuid(), 'MS Chadar', 'چادر', '1.2mm', 'kg', 220),
  (gen_random_uuid(), 'MS Chadar', 'چادر', 'CR', 'kg', 230),
  (gen_random_uuid(), 'MS Chadar', 'چادر', 'HRC', 'kg', 240),
  (gen_random_uuid(), 'MS Sheet', 'شیٹ', '2mm', 'kg', 250),
  (gen_random_uuid(), 'MS Sheet', 'شیٹ', '2.3mm', 'kg', 260),
  (gen_random_uuid(), 'MS Sheet', 'شیٹ', '4mm', 'kg', 270),
  (gen_random_uuid(), 'MS Sheet', 'شیٹ', '5mm', 'kg', 280),
  (gen_random_uuid(), 'MS Sheet', 'شیٹ', '6mm', 'kg', 290),
  (gen_random_uuid(), 'MS Sheet', 'شیٹ', '7mm', 'kg', 300),
  (gen_random_uuid(), 'MS Sheet', 'شیٹ', '8mm', 'kg', 310),
  (gen_random_uuid(), 'MS Sheet', 'شیٹ', '10mm', 'kg', 320),
  (gen_random_uuid(), 'MS Sheet', 'شیٹ', '12mm', 'kg', 330),
  (gen_random_uuid(), 'MS Sheet', 'شیٹ', '14mm', 'kg', 340),
  (gen_random_uuid(), 'MS Sheet', 'شیٹ', '18mm', 'kg', 350),
  (gen_random_uuid(), 'MS Sheet', 'شیٹ', '24mm', 'kg', 360),
  (gen_random_uuid(), 'Checker Plate', 'چیکر پلیٹ', '1.5mm', 'kg', 370),
  (gen_random_uuid(), 'Checker Plate', 'چیکر پلیٹ', '2mm', 'kg', 380),
  (gen_random_uuid(), 'Checker Plate', 'چیکر پلیٹ', '2.3mm', 'kg', 390),
  (gen_random_uuid(), 'Checker Plate', 'چیکر پلیٹ', '2.5mm', 'kg', 400),
  (gen_random_uuid(), 'Flat Bar', 'فلیٹ بار', '1 inch', 'kg', 410),
  (gen_random_uuid(), 'Flat Bar', 'فلیٹ بار', '2 inch', 'kg', 420),
  (gen_random_uuid(), 'Flat Bar', 'فلیٹ بار', '3 inch', 'kg', 430),
  (gen_random_uuid(), 'Flat Bar', 'فلیٹ بار', '4 inch', 'kg', 440);
--> statement-breakpoint
INSERT INTO permissions (code, description) VALUES
  ('products.view', 'See the item list and rates'),
  ('products.manage', 'Add items and change rates');
--> statement-breakpoint
INSERT INTO role_permissions (role_id, permission_code) VALUES
  ('00000000-0000-7000-8000-000000000101', 'products.view'),
  ('00000000-0000-7000-8000-000000000101', 'products.manage'),
  ('00000000-0000-7000-8000-000000000102', 'products.view'),
  ('00000000-0000-7000-8000-000000000102', 'products.manage'),
  ('00000000-0000-7000-8000-000000000103', 'products.view'),
  ('00000000-0000-7000-8000-000000000103', 'products.manage'),
  ('00000000-0000-7000-8000-000000000104', 'products.view');
