CREATE TABLE "employee_signatures" (
	"id" uuid PRIMARY KEY NOT NULL,
	"transaction_id" uuid NOT NULL,
	"image" text NOT NULL,
	"sha256" text NOT NULL,
	"replace_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid NOT NULL,
	CONSTRAINT "employee_signatures_png_chk" CHECK (starts_with("employee_signatures"."image", 'data:image/png'))
);
--> statement-breakpoint
CREATE TABLE "employee_transactions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"number" text NOT NULL,
	"employee_id" uuid NOT NULL,
	"tx_date" date NOT NULL,
	"type" text NOT NULL,
	"category" text NOT NULL,
	"amount" numeric(18, 2) NOT NULL,
	"method" text NOT NULL,
	"account_id" uuid NOT NULL,
	"description" text NOT NULL,
	"notes" text,
	"status" text DEFAULT 'POSTED' NOT NULL,
	"reverse_reason" text,
	"reversed_at" timestamp with time zone,
	"reversed_by" uuid,
	"idempotency_key" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid NOT NULL,
	CONSTRAINT "employee_transactions_number_unique" UNIQUE("number"),
	CONSTRAINT "employee_transactions_idempotency_key_unique" UNIQUE("idempotency_key"),
	CONSTRAINT "employee_tx_type_chk" CHECK ("employee_transactions"."type" in ('SALARY_ADVANCE','EMERGENCY_LOAN','OTHER_ADVANCE','EIDI','BONUS','GIFT','OTHER_ASSISTANCE','REPAYMENT')),
	CONSTRAINT "employee_tx_category_chk" CHECK (("employee_transactions"."category" = 'RECOVERABLE' and "employee_transactions"."type" in ('SALARY_ADVANCE','EMERGENCY_LOAN','OTHER_ADVANCE'))
       or ("employee_transactions"."category" = 'NON_RECOVERABLE' and "employee_transactions"."type" in ('EIDI','BONUS','GIFT','OTHER_ASSISTANCE'))
       or ("employee_transactions"."category" = 'REPAYMENT' and "employee_transactions"."type" = 'REPAYMENT')),
	CONSTRAINT "employee_tx_method_chk" CHECK ("employee_transactions"."method" in ('CASH','BANK_TRANSFER','CHEQUE','RAAST','JAZZCASH','EASYPAISA','CARD')),
	CONSTRAINT "employee_tx_status_chk" CHECK ("employee_transactions"."status" in ('POSTED','REVERSED')),
	CONSTRAINT "employee_tx_amount_chk" CHECK ("employee_transactions"."amount" > 0)
);
--> statement-breakpoint
CREATE TABLE "employees" (
	"id" uuid PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"full_name" text NOT NULL,
	"phone" text,
	"designation" text,
	"joining_date" date,
	"status" text DEFAULT 'ACTIVE' NOT NULL,
	"notes" text,
	"version" integer DEFAULT 1 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid NOT NULL,
	CONSTRAINT "employees_code_unique" UNIQUE("code"),
	CONSTRAINT "employees_status_chk" CHECK ("employees"."status" in ('ACTIVE','INACTIVE'))
);
--> statement-breakpoint
ALTER TABLE "employee_signatures" ADD CONSTRAINT "employee_signatures_transaction_id_employee_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."employee_transactions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_signatures" ADD CONSTRAINT "employee_signatures_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_transactions" ADD CONSTRAINT "employee_transactions_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_transactions" ADD CONSTRAINT "employee_transactions_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_transactions" ADD CONSTRAINT "employee_transactions_reversed_by_users_id_fk" FOREIGN KEY ("reversed_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee_transactions" ADD CONSTRAINT "employee_transactions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employees" ADD CONSTRAINT "employees_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "employee_signatures_tx" ON "employee_signatures" USING btree ("transaction_id","created_at");--> statement-breakpoint
CREATE INDEX "employee_tx_employee_date" ON "employee_transactions" USING btree ("employee_id","tx_date");--> statement-breakpoint
CREATE INDEX "employee_tx_date" ON "employee_transactions" USING btree ("tx_date");--> statement-breakpoint
CREATE INDEX "employees_name" ON "employees" USING btree ("full_name");--> statement-breakpoint
-- Ledger accounts for staff money (13 Dec 2026). Advances are an asset (owed back to the shop);
-- Eidi, bonuses and gifts are expenses and never become employee debt.
INSERT INTO accounts (id, code, name, type, parent_id, is_postable, requires_party, money_kind) VALUES
  ('00000000-0000-7000-8000-000000001400', '1400', 'Employee Advances',              'ASSET',   NULL, true, false, NULL),
  ('00000000-0000-7000-8000-000000005700', '5700', 'Staff Eidi',                     'EXPENSE', NULL, true, false, NULL),
  ('00000000-0000-7000-8000-000000005710', '5710', 'Staff Bonuses',                  'EXPENSE', NULL, true, false, NULL),
  ('00000000-0000-7000-8000-000000005720', '5720', 'Staff Gifts & Assistance',       'EXPENSE', NULL, true, false, NULL);
--> statement-breakpoint
-- A saved employee transaction is frozen; the only change is POSTED -> REVERSED with a reason.
CREATE FUNCTION ibms_freeze_employee_tx() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Employee transactions are never deleted; reverse instead' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF OLD.status = 'POSTED' AND NEW.status = 'REVERSED'
     AND NEW.reverse_reason IS NOT NULL AND NEW.reversed_at IS NOT NULL AND NEW.reversed_by IS NOT NULL
     AND (to_jsonb(NEW) - 'status' - 'reverse_reason' - 'reversed_at' - 'reversed_by')
       = (to_jsonb(OLD) - 'status' - 'reverse_reason' - 'reversed_at' - 'reversed_by') THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'A saved employee transaction can only be reversed' USING ERRCODE = 'insufficient_privilege';
END $$;
--> statement-breakpoint
CREATE TRIGGER employee_transactions_frozen BEFORE UPDATE OR DELETE ON employee_transactions FOR EACH ROW EXECUTE FUNCTION ibms_freeze_employee_tx();
--> statement-breakpoint
CREATE TRIGGER employee_signatures_append_only BEFORE UPDATE OR DELETE ON employee_signatures FOR EACH ROW EXECUTE FUNCTION ibms_append_only();
--> statement-breakpoint
CREATE FUNCTION ibms_no_delete_employee() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Employees are never deleted; deactivate instead' USING ERRCODE = 'insufficient_privilege';
END $$;
--> statement-breakpoint
CREATE TRIGGER employees_no_delete BEFORE DELETE ON employees FOR EACH ROW EXECUTE FUNCTION ibms_no_delete_employee();
--> statement-breakpoint
INSERT INTO permissions (code, description) VALUES
  ('employees.view',    'See employees, their advances, Eidi and receipts'),
  ('employees.manage',  'Add and edit employees, activate or deactivate them'),
  ('employees.pay',     'Record advances, Eidi, bonuses and repayments, and take signatures'),
  ('employees.reverse', 'Reverse an employee transaction');
--> statement-breakpoint
INSERT INTO role_permissions (role_id, permission_code) VALUES
  ('00000000-0000-7000-8000-000000000101', 'employees.view'),
  ('00000000-0000-7000-8000-000000000101', 'employees.manage'),
  ('00000000-0000-7000-8000-000000000101', 'employees.pay'),
  ('00000000-0000-7000-8000-000000000101', 'employees.reverse'),
  ('00000000-0000-7000-8000-000000000102', 'employees.view'),
  ('00000000-0000-7000-8000-000000000102', 'employees.manage'),
  ('00000000-0000-7000-8000-000000000102', 'employees.pay'),
  ('00000000-0000-7000-8000-000000000102', 'employees.reverse'),
  ('00000000-0000-7000-8000-000000000103', 'employees.view'),
  ('00000000-0000-7000-8000-000000000103', 'employees.pay');
