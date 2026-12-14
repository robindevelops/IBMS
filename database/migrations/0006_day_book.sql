CREATE TABLE "cash_counts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"count_date" date NOT NULL,
	"account_id" uuid NOT NULL,
	"expected" numeric(18, 2) NOT NULL,
	"counted" numeric(18, 2) NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid NOT NULL,
	CONSTRAINT "cash_counts_counted_chk" CHECK ("cash_counts"."counted" >= 0)
);
--> statement-breakpoint
CREATE TABLE "cash_outs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"number" text NOT NULL,
	"out_date" date NOT NULL,
	"kind" text NOT NULL,
	"from_account_id" uuid NOT NULL,
	"to_account_id" uuid NOT NULL,
	"amount" numeric(18, 2) NOT NULL,
	"paid_to" text,
	"notes" text,
	"status" text DEFAULT 'POSTED' NOT NULL,
	"cancel_reason" text,
	"cancelled_at" timestamp with time zone,
	"cancelled_by" uuid,
	"idempotency_key" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid NOT NULL,
	CONSTRAINT "cash_outs_number_unique" UNIQUE("number"),
	CONSTRAINT "cash_outs_idempotency_key_unique" UNIQUE("idempotency_key"),
	CONSTRAINT "cash_outs_kind_chk" CHECK ("cash_outs"."kind" in ('EXPENSE','OWNER_DRAWING','TRANSFER')),
	CONSTRAINT "cash_outs_status_chk" CHECK ("cash_outs"."status" in ('POSTED','CANCELLED')),
	CONSTRAINT "cash_outs_amount_chk" CHECK ("cash_outs"."amount" > 0),
	CONSTRAINT "cash_outs_accounts_chk" CHECK ("cash_outs"."from_account_id" <> "cash_outs"."to_account_id")
);
--> statement-breakpoint
ALTER TABLE "cash_counts" ADD CONSTRAINT "cash_counts_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_counts" ADD CONSTRAINT "cash_counts_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_outs" ADD CONSTRAINT "cash_outs_from_account_id_accounts_id_fk" FOREIGN KEY ("from_account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_outs" ADD CONSTRAINT "cash_outs_to_account_id_accounts_id_fk" FOREIGN KEY ("to_account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_outs" ADD CONSTRAINT "cash_outs_cancelled_by_users_id_fk" FOREIGN KEY ("cancelled_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_outs" ADD CONSTRAINT "cash_outs_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cash_counts_date" ON "cash_counts" USING btree ("count_date","account_id");--> statement-breakpoint
CREATE INDEX "cash_outs_date" ON "cash_outs" USING btree ("out_date");--> statement-breakpoint
-- Shop expense accounts for the day book (owner chose "shop expenses" and "owner took cash", 13 Dec 2026).
-- Owner Drawings (3200) already exists for cash the owner takes.
INSERT INTO accounts (id, code, name, type, parent_id, is_postable, requires_party, money_kind) VALUES
  ('00000000-0000-7000-8000-000000005100', '5100', 'Shop Rent',               'EXPENSE', NULL, true, false, NULL),
  ('00000000-0000-7000-8000-000000005200', '5200', 'Electricity Bill',        'EXPENSE', NULL, true, false, NULL),
  ('00000000-0000-7000-8000-000000005300', '5300', 'Internet & Phone Bill',   'EXPENSE', NULL, true, false, NULL),
  ('00000000-0000-7000-8000-000000005400', '5400', 'Tea & Food',              'EXPENSE', NULL, true, false, NULL),
  ('00000000-0000-7000-8000-000000005500', '5500', 'Transport & Fuel',        'EXPENSE', NULL, true, false, NULL),
  ('00000000-0000-7000-8000-000000005600', '5600', 'Repairs & Maintenance',   'EXPENSE', NULL, true, false, NULL),
  ('00000000-0000-7000-8000-000000005900', '5900', 'Other Expenses',          'EXPENSE', NULL, true, false, NULL);
--> statement-breakpoint
-- A money-out entry is frozen once saved: the only change is POSTED -> CANCELLED with a reason.
CREATE FUNCTION ibms_freeze_cash_out() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Money-out entries are never deleted; cancel instead' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF OLD.status = 'POSTED' AND NEW.status = 'CANCELLED'
     AND NEW.cancel_reason IS NOT NULL AND NEW.cancelled_at IS NOT NULL AND NEW.cancelled_by IS NOT NULL
     AND (to_jsonb(NEW) - 'status' - 'cancel_reason' - 'cancelled_at' - 'cancelled_by')
       = (to_jsonb(OLD) - 'status' - 'cancel_reason' - 'cancelled_at' - 'cancelled_by') THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'A saved money-out entry can only be cancelled' USING ERRCODE = 'insufficient_privilege';
END $$;
--> statement-breakpoint
CREATE TRIGGER cash_outs_frozen BEFORE UPDATE OR DELETE ON cash_outs FOR EACH ROW EXECUTE FUNCTION ibms_freeze_cash_out();
--> statement-breakpoint
CREATE TRIGGER cash_counts_append_only BEFORE UPDATE OR DELETE ON cash_counts FOR EACH ROW EXECUTE FUNCTION ibms_append_only();
--> statement-breakpoint
INSERT INTO permissions (code, description) VALUES
  ('daybook.view',   'See the day book: cash in, cash out and cash counts'),
  ('daybook.create', 'Record money taken out and count the cash'),
  ('daybook.cancel', 'Cancel a money-out entry');
--> statement-breakpoint
INSERT INTO role_permissions (role_id, permission_code) VALUES
  ('00000000-0000-7000-8000-000000000101', 'daybook.view'),
  ('00000000-0000-7000-8000-000000000101', 'daybook.create'),
  ('00000000-0000-7000-8000-000000000101', 'daybook.cancel'),
  ('00000000-0000-7000-8000-000000000102', 'daybook.view'),
  ('00000000-0000-7000-8000-000000000102', 'daybook.create'),
  ('00000000-0000-7000-8000-000000000102', 'daybook.cancel'),
  ('00000000-0000-7000-8000-000000000103', 'daybook.view'),
  ('00000000-0000-7000-8000-000000000103', 'daybook.create');
