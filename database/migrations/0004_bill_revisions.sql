CREATE TABLE "sales_invoice_revisions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"invoice_id" uuid NOT NULL,
	"revision" integer NOT NULL,
	"reason" text NOT NULL,
	"before" jsonb NOT NULL,
	"after" jsonb NOT NULL,
	"edited_at" timestamp with time zone DEFAULT now() NOT NULL,
	"edited_by" uuid NOT NULL,
	CONSTRAINT "sales_invoice_revisions_once" UNIQUE("invoice_id","revision"),
	CONSTRAINT "sales_invoice_revisions_reason_chk" CHECK (length(trim("sales_invoice_revisions"."reason")) > 0),
	CONSTRAINT "sales_invoice_revisions_no_chk" CHECK ("sales_invoice_revisions"."revision" >= 2)
);
--> statement-breakpoint
ALTER TABLE "sales_invoice_lines" DROP CONSTRAINT "sales_invoice_lines_no";--> statement-breakpoint
ALTER TABLE "sales_invoice_lines" ADD COLUMN "revision" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "sales_invoices" ADD COLUMN "revision" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "sales_invoices" ADD COLUMN "edited_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "sales_invoices" ADD COLUMN "edited_by" uuid;--> statement-breakpoint
ALTER TABLE "sales_invoice_revisions" ADD CONSTRAINT "sales_invoice_revisions_invoice_id_sales_invoices_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."sales_invoices"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_invoice_revisions" ADD CONSTRAINT "sales_invoice_revisions_edited_by_users_id_fk" FOREIGN KEY ("edited_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_invoices" ADD CONSTRAINT "sales_invoices_edited_by_users_id_fk" FOREIGN KEY ("edited_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_invoice_lines" ADD CONSTRAINT "sales_invoice_lines_no" UNIQUE("invoice_id","revision","line_no");--> statement-breakpoint
-- Editing a saved bill (added 13 Dec 2026 at the owner's request).
-- A bill can now be corrected, but nothing is lost: the old version goes into
-- sales_invoice_revisions (append-only) first, old lines stay in place under their
-- revision number, and the ledger reverses the old amounts and posts the new ones.
-- The customer can't be changed, and the total can't go below what is already paid on it.
CREATE OR REPLACE FUNCTION ibms_freeze_sales_invoice() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  editable text[] := ARRAY['invoice_date','book_ref','customer_name_snapshot','subtotal','discount_total','charges_total','grand_total','notes','revision','edited_at','edited_by'];
  paid numeric;
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Bills are never deleted; cancel instead' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF OLD.status = 'DRAFT' THEN RETURN NEW; END IF;
  IF OLD.status = 'POSTED' AND NEW.status = 'CANCELLED'
     AND NEW.cancelled_at IS NOT NULL AND NEW.cancelled_by IS NOT NULL AND length(trim(COALESCE(NEW.cancel_reason, ''))) > 0
     AND (to_jsonb(NEW) - ARRAY['status','cancelled_at','cancelled_by','cancel_reason'])
       = (to_jsonb(OLD) - ARRAY['status','cancelled_at','cancelled_by','cancel_reason']) THEN
    IF EXISTS (SELECT 1 FROM payment_allocations pa JOIN payments p ON p.id = pa.payment_id
               WHERE pa.document_type = 'SALES_INVOICE' AND pa.document_id = OLD.id AND p.status = 'POSTED') THEN
      RAISE EXCEPTION 'Bill % has payments allocated to it and cannot be cancelled', OLD.number USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF OLD.status = 'POSTED' AND NEW.status = 'POSTED'
     AND NEW.revision = OLD.revision + 1 AND NEW.edited_at IS NOT NULL AND NEW.edited_by IS NOT NULL
     AND (to_jsonb(NEW) - editable) = (to_jsonb(OLD) - editable)
     AND EXISTS (SELECT 1 FROM sales_invoice_revisions r WHERE r.invoice_id = OLD.id AND r.revision = NEW.revision) THEN
    SELECT COALESCE(sum(pa.amount), 0) INTO paid FROM payment_allocations pa JOIN payments p ON p.id = pa.payment_id
     WHERE pa.document_type = 'SALES_INVOICE' AND pa.document_id = OLD.id AND p.status = 'POSTED';
    IF NEW.grand_total < paid THEN
      RAISE EXCEPTION 'Bill % already has % paid on it; its total cannot go below that', OLD.number, paid USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Bill % is % and cannot be changed this way', OLD.number, OLD.status USING ERRCODE = 'insufficient_privilege';
END $$;
--> statement-breakpoint
CREATE TRIGGER sales_invoice_revisions_append_only BEFORE UPDATE OR DELETE ON sales_invoice_revisions FOR EACH ROW EXECUTE FUNCTION ibms_append_only();
--> statement-breakpoint
INSERT INTO permissions (code, description) VALUES ('bills.edit', 'Correct a saved bill (history is kept)');
--> statement-breakpoint
INSERT INTO role_permissions (role_id, permission_code) VALUES
  ('00000000-0000-7000-8000-000000000101', 'bills.edit'),
  ('00000000-0000-7000-8000-000000000102', 'bills.edit');
