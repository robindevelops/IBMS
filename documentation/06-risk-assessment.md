# Task 10: Risk Assessment

Each risk has a **likelihood** (L/M/H), an **impact** (L/M/H) and specific prevention, detection and recovery measures. References to rules such as D8 point to [../database/01-database-design.md](../database/01-database-design.md#4-integrity-rules-enforced-in-the-database).

## 1. Financial and inventory accuracy risks

### R1. Incorrect stock calculations (Likelihood M, Impact H)
**How it happens:** stock updated in one place but not another; double deduction on retry; returns restocked twice; units confused (sheets vs kg); cutting leaves invisible remnants; manual "fixes".
**Prevention:**
- Stock changes only through the stock ledger engine; `stock_balances` updated in the same transaction as the movement.
- `UNIQUE (source_type, source_line_id, movement_type)` makes double deduction impossible (D8).
- Every line stores quantity in its entered unit **and** converted stock unit; conversion factors are snapshotted.
- Dual-quantity tracking for sheets (sheets + kg) and a conversion document for cutting.
- No direct editing of stock. Adjustments need reasons and approval.
**Detection:** nightly check that balances = sum of movements and inventory value = GL inventory; stock count variances report.
**Recovery:** rebuild caches from the ledger; correcting adjustment with approval.

### R2. Incorrect profit calculations (M, H)
**How it happens:** revenue shown as profit; COGS taken from today's purchase price instead of the cost at the time; owner drawings recorded as expenses; returns not reversing COGS; freight left out of cost; non-stock items mis-classified.
**Prevention:**
- Profit is always derived from the general ledger. There's no separate profit arithmetic in application code.
- Cost at sale (`unit_cost_at_sale`) stored on each line and movement at posting time.
- Returns come back at the original cost.
- Drawings have their own equity account and their own form.
- Dashboard and reports label revenue, gross profit, net profit, cash received and outstanding separately.
- Accountant reviews the chart of accounts and the monthly P&L during Phase 3.
**Detection:** P&L net profit = change in equity (automated test); gross margin outliers report (sales below cost).

### R3. Customer ledger (khata) inconsistencies (M, H)
**How it happens:** balances typed by hand; separate khata table drifting from accounts; wrong opening balances; payment recorded against the wrong customer; walk-in sales mixed with credit customers.
**Prevention:**
- The khata is a view over the journal (single source of truth).
- Opening balances imported with a dry run, then printed and checked against the paper khata before go-live; parallel run.
- Customer picker shows phone + business name + current balance to avoid choosing the wrong "Ahmad".
- A wrong-customer payment is corrected with a reversal + a new payment (both visible).
**Detection:** nightly: AR control account = sum of all customer sub-ledgers; customer-confirmed statements for major customers quarterly.

### R4. Duplicate payments (M, H)
**How it happens:** double-click; network retry; two staff recording the same payment; the same cheque entered twice.
**Prevention:** idempotency keys (D10); status guards; unique cheque constraint; soft duplicate warning (same party + amount + date) requiring override reason; receipts printed with numbers that are shown to the customer.
**Detection:** daily cash report and day close; duplicate-suspect report.
**Recovery:** reverse the duplicate (never delete).

### R5. Invoice editing and cancellation abuse (H, H)
**How it happens:** a cash invoice is cancelled after the customer leaves and the cash is pocketed; prices changed after printing; backdated invoices.
**Prevention:**
- Posted invoices are immutable (DB trigger D7). Correction = cancel and replace, or credit note.
- Cancellation needs a reason and owner approval (configurable time window, e.g. same-day by admin, later only owner).
- Cancelled invoices stay visible, print with a "CANCELLED" watermark, and appear on the owner's cancellation report.
- Backdating needs permission; period locks.
- Previous-balance printing on invoices lets customers notice discrepancies.
**Detection:** monthly control review; audit log; alerts on cancellations above an amount.

### R6. Rounding and decimal errors (M, M)
**Prevention:** `NUMERIC` in DB, decimal.js in code; a single, documented rounding policy (line totals rounded to 2 decimals, invoice total = sum of rounded lines, optional round-off to whole rupees posted to a round-off account); property tests for totals.

## 2. Data and operational risks

### R7. Data loss (L–M, H)
**How it happens:** disk failure, provider outage, ransomware, accidental DROP, fire/theft (if hosted locally), lost encryption key.
**Prevention:** continuous WAL archiving + nightly encrypted dumps off-site, plus a second copy held by the owner; append-only/object-locked backup bucket; keys stored off-server in two places; no direct production DB access; migrations tested on staging.
**Detection:** "backup freshness" alert; weekly automated restore test.
**Recovery:** documented point-in-time restore runbook (RTO 4 h, RPO 15 min).

### R8. Backup and recovery failures (M, H)
**How it happens:** backups silently failing; backups that can't be restored; nobody knows how to restore; keys lost.
**Prevention:** automated weekly restore into a scratch DB with integrity checks; quarterly full drill onto a fresh server by following the runbook; restore instructions written for someone other than the developer; key escrow with the owner.
**Detection:** alert if the restore test fails or hasn't run.

### R9. Unauthorized access (M, H)
**How it happens:** shared passwords; ex-employee accounts; stolen phone; weak admin password; exposed database port; unpatched software.
**Prevention:** individual accounts; 2FA for owner/admin; deny-by-default permissions; immediate deactivation process; session timeouts and remote logout; firewall with DB not exposed; automatic security updates; dependency scanning. See the security plan.
**Detection:** failed-login alerts; new-device login notification to the owner; audit log review.

### R10. Internet or power outage stops billing (H, M)
**Prevention:** dual internet with failover; UPS; option of local hosting (architecture §6); manual numbered invoice book with a later-entry procedure; auto-saved drafts.
**Detection:** uptime monitor alerts.

### R11. Wrong or incomplete opening data (H, H)
**Prevention:** go-live at a month start; physical stock count just before go-live; dry-run imports with totals; family verifies every customer statement; parallel run.

### R12. Staff don't adopt the system (M, H)
**How it happens:** billing slower than paper; confusing screens; English-only.
**Prevention:** billing screen designed and tested with real counter staff in Phase 0; under-60-second invoice target; training sessions; Urdu in Phase 5; quick-reference card at the counter; fix daily annoyances quickly after go-live.

## 3. Project and business risks

### R13. Scope creep and over-ambition (H, H)
**Prevention:** strict phases with completion criteria; anything new goes on a backlog and is prioritized after go-live; MVP limited to core trading + khata.

### R14. Single-developer dependency ("bus factor") (H, H)
**Prevention:** documentation (this blueprint, ADRs, runbooks); conventional technology; tests; source code and infrastructure accounts owned by the **business**, not the individual, with the owner holding admin access to git hosting, VPS, domain and backup storage.

### R15. Tax/FBR non-compliance (depends on registration; M, H)
**Prevention:** confirm status with a consultant before Phase 2; tax rules configurable; immutable invoices with credit/debit notes; never claim compliance until a licensed integration is live and verified.

### R16. Requirements misunderstanding (M, H)
**Prevention:** open questions answered before design is final; shop visit; workflow document reviewed by the family; UAT with real scenarios; parallel run.

### R17. Performance degradation over years (L, M)
**Prevention:** proper indexes; pagination; reports from SQL views/materialized views; archived periods; load test with 5 years of synthetic transactions before go-live.

### R18. Security vulnerabilities in dependencies/frameworks (M, H)
**Prevention:** small, mainstream dependency set; Renovate/Dependabot; monthly patch routine; separate backend keeps the attack surface simple; subscribe to security advisories for NestJS, Node.js, PostgreSQL and React.

## 4. Risk heat map (summary)

| | Low impact | Medium impact | High impact |
|---|---|---|---|
| **High likelihood** | | R10 | R5, R11, R13, R14 |
| **Medium likelihood** | | R6 | R1, R2, R3, R4, R8, R9, R12, R15, R16, R18 |
| **Low likelihood** | | R17 | R7 |

The top five to watch: **R11 (opening data), R5 (invoice cancellation abuse), R13 (scope creep), R14 (bus factor), R3 (khata consistency).**
