-- Integrity rules enforced by PostgreSQL itself (database design §4).
-- The application checks all of these too; these triggers make sure a bug or a
-- manual SQL session cannot break them.

-- D1: every journal entry balances and has at least two lines (checked at commit).
CREATE FUNCTION ibms_check_entry_balanced() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_entry uuid;
  v_lines int;
  v_debit numeric;
  v_credit numeric;
BEGIN
  IF TG_TABLE_NAME = 'journal_entries' THEN v_entry := NEW.id; ELSE v_entry := NEW.entry_id; END IF;
  SELECT count(*), COALESCE(sum(debit), 0), COALESCE(sum(credit), 0)
    INTO v_lines, v_debit, v_credit
    FROM journal_lines WHERE entry_id = v_entry;
  IF v_lines < 2 THEN
    RAISE EXCEPTION 'Journal entry % has % line(s); at least 2 are required', v_entry, v_lines USING ERRCODE = 'check_violation';
  END IF;
  IF v_debit <> v_credit THEN
    RAISE EXCEPTION 'Journal entry % does not balance: debit % <> credit %', v_entry, v_debit, v_credit USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END $$;

CREATE CONSTRAINT TRIGGER journal_lines_balanced
  AFTER INSERT ON journal_lines DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION ibms_check_entry_balanced();
CREATE CONSTRAINT TRIGGER journal_entries_balanced
  AFTER INSERT ON journal_entries DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION ibms_check_entry_balanced();

-- D3 / D4: lines only go to postable, active accounts; receivable/payable lines name a party.
CREATE FUNCTION ibms_check_line_account() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE a accounts%ROWTYPE;
BEGIN
  SELECT * INTO a FROM accounts WHERE id = NEW.account_id;
  IF NOT a.is_postable OR NOT a.is_active THEN
    RAISE EXCEPTION 'Account % (%) does not accept postings', a.code, a.name USING ERRCODE = 'check_violation';
  END IF;
  IF a.requires_party AND NEW.party_id IS NULL THEN
    RAISE EXCEPTION 'Account % (%) requires a party on every line', a.code, a.name USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER journal_lines_account_rules
  BEFORE INSERT ON journal_lines
  FOR EACH ROW EXECUTE FUNCTION ibms_check_line_account();

-- D6: ledgers and history are append-only.
CREATE FUNCTION ibms_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% is append-only: % is not allowed. Corrections are made with new, reversing records.', TG_TABLE_NAME, TG_OP
    USING ERRCODE = 'insufficient_privilege';
END $$;

CREATE TRIGGER journal_entries_append_only BEFORE UPDATE OR DELETE ON journal_entries FOR EACH ROW EXECUTE FUNCTION ibms_append_only();
CREATE TRIGGER journal_lines_append_only BEFORE UPDATE OR DELETE ON journal_lines FOR EACH ROW EXECUTE FUNCTION ibms_append_only();
CREATE TRIGGER audit_logs_append_only BEFORE UPDATE OR DELETE ON audit_logs FOR EACH ROW EXECUTE FUNCTION ibms_append_only();
CREATE TRIGGER payment_lines_append_only BEFORE UPDATE OR DELETE ON payment_lines FOR EACH ROW EXECUTE FUNCTION ibms_append_only();
CREATE TRIGGER payment_allocations_append_only BEFORE UPDATE OR DELETE ON payment_allocations FOR EACH ROW EXECUTE FUNCTION ibms_append_only();
CREATE TRIGGER sales_invoice_lines_append_only BEFORE UPDATE OR DELETE ON sales_invoice_lines FOR EACH ROW EXECUTE FUNCTION ibms_append_only();

-- D7: a saved bill is frozen. The only change allowed is POSTED -> CANCELLED, and only
-- when no payment is allocated to it.
CREATE FUNCTION ibms_freeze_sales_invoice() RETURNS trigger LANGUAGE plpgsql AS $$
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
  RAISE EXCEPTION 'Bill % is % and cannot be changed', OLD.number, OLD.status USING ERRCODE = 'insufficient_privilege';
END $$;

CREATE TRIGGER sales_invoices_frozen
  BEFORE UPDATE OR DELETE ON sales_invoices
  FOR EACH ROW EXECUTE FUNCTION ibms_freeze_sales_invoice();

-- Payments: never deleted; the only allowed change is POSTED -> REVERSED.
CREATE FUNCTION ibms_freeze_payment() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Payments are never deleted; reverse instead' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF OLD.status = 'POSTED' AND NEW.status = 'REVERSED'
     AND (to_jsonb(NEW) - 'status') = (to_jsonb(OLD) - 'status') THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Payment % cannot be changed', OLD.number USING ERRCODE = 'insufficient_privilege';
END $$;

CREATE TRIGGER payments_frozen
  BEFORE UPDATE OR DELETE ON payments
  FOR EACH ROW EXECUTE FUNCTION ibms_freeze_payment();

-- Allocations: a payment can't allocate more than it is worth, a bill can't receive
-- more than its total, and both must belong to the same customer (checked at commit).
CREATE FUNCTION ibms_check_allocation() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  p payments%ROWTYPE;
  inv sales_invoices%ROWTYPE;
  v_by_payment numeric;
  v_by_invoice numeric;
BEGIN
  SELECT * INTO p FROM payments WHERE id = NEW.payment_id;
  IF p.status <> 'POSTED' OR p.direction <> 'RECEIPT' THEN
    RAISE EXCEPTION 'Payment % cannot be allocated (status %, direction %)', p.number, p.status, p.direction USING ERRCODE = 'check_violation';
  END IF;
  SELECT * INTO inv FROM sales_invoices WHERE id = NEW.document_id;
  IF inv.id IS NULL OR inv.status <> 'POSTED' THEN
    RAISE EXCEPTION 'Allocation target % is not a posted bill', NEW.document_id USING ERRCODE = 'check_violation';
  END IF;
  IF inv.customer_id <> p.party_id THEN
    RAISE EXCEPTION 'Payment % and bill % belong to different customers', p.number, inv.number USING ERRCODE = 'check_violation';
  END IF;
  SELECT sum(amount) INTO v_by_payment FROM payment_allocations WHERE payment_id = p.id;
  IF v_by_payment > p.total_amount THEN
    RAISE EXCEPTION 'Payment % is over-allocated: % > %', p.number, v_by_payment, p.total_amount USING ERRCODE = 'check_violation';
  END IF;
  SELECT sum(pa.amount) INTO v_by_invoice FROM payment_allocations pa JOIN payments pp ON pp.id = pa.payment_id
   WHERE pa.document_type = 'SALES_INVOICE' AND pa.document_id = inv.id AND pp.status = 'POSTED';
  IF v_by_invoice > inv.grand_total THEN
    RAISE EXCEPTION 'Bill % would be over-paid: % > %', inv.number, v_by_invoice, inv.grand_total USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END $$;

CREATE CONSTRAINT TRIGGER payment_allocations_valid
  AFTER INSERT ON payment_allocations DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION ibms_check_allocation();

-- A payment's lines must add up to its total (checked at commit).
CREATE FUNCTION ibms_check_payment_lines() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_total numeric; v_lines numeric;
BEGIN
  SELECT total_amount INTO v_total FROM payments WHERE id = NEW.id;
  SELECT COALESCE(sum(amount), 0) INTO v_lines FROM payment_lines WHERE payment_id = NEW.id;
  IF v_lines <> v_total THEN
    RAISE EXCEPTION 'Payment % lines add up to %, not %', NEW.number, v_lines, v_total USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END $$;

CREATE CONSTRAINT TRIGGER payments_lines_match_total
  AFTER INSERT ON payments DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION ibms_check_payment_lines();

-- Customer khata: a view over the receivable lines of the journal (design §5.1).
-- It cannot disagree with the books, because it is the books.
CREATE VIEW v_party_ledger AS
SELECT jl.party_id,
       a.code AS control_account,
       je.entry_date,
       je.number AS entry_number,
       je.source_type,
       je.source_id,
       je.purpose,
       je.memo,
       jl.debit,
       jl.credit,
       sum(jl.debit - jl.credit) OVER (
         PARTITION BY jl.party_id, a.id
         ORDER BY je.entry_date, je.posted_at, je.id, jl.line_no
       ) AS running_balance,
       je.posted_at
FROM journal_lines jl
JOIN journal_entries je ON je.id = jl.entry_id
JOIN accounts a ON a.id = jl.account_id
WHERE a.requires_party;

-- What each bill has received, and what is still pending. Allocations of reversed payments no longer count.
CREATE VIEW v_sales_invoice_balances AS
SELECT si.id,
       si.grand_total,
       COALESCE(al.paid, 0)::numeric(18,2) AS paid,
       CASE WHEN si.status = 'POSTED' THEN (si.grand_total - COALESCE(al.paid, 0))::numeric(18,2) ELSE 0::numeric(18,2) END AS outstanding,
       CASE
         WHEN si.status <> 'POSTED' THEN si.status
         WHEN si.grand_total - COALESCE(al.paid, 0) <= 0 THEN 'PAID'
         WHEN COALESCE(al.paid, 0) > 0 THEN 'PARTIAL'
         ELSE 'PENDING'
       END AS payment_state
FROM sales_invoices si
LEFT JOIN (
  SELECT pa.document_id, sum(pa.amount) AS paid
  FROM payment_allocations pa
  JOIN payments p ON p.id = pa.payment_id AND p.status = 'POSTED'
  WHERE pa.document_type = 'SALES_INVOICE'
  GROUP BY pa.document_id
) al ON al.document_id = si.id;
