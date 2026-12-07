# Task 3: Business Workflows and Their Effects on Stock and Accounts

This document describes each real-world workflow, step by step, and states exactly what it does to **stock** and to the **accounts**. Before any code is written, the family and their accountant should read it and confirm it matches how the shop really works.

## 0. Accounting basics used in this document (in plain English)

**Double-entry bookkeeping** means every transaction is recorded in at least two accounts: one **debit** and one **credit** of equal total. For example, a cash sale is not just "sales +1,000". It is "cash went up 1,000 (debit Cash)" and "we earned 1,000 of revenue (credit Sales)". Because the two sides must always be equal, a missing or duplicated half shows up immediately in the trial balance.

| Account type | Increases with | Examples at Ittehad |
|---|---|---|
| Asset | Debit | Cash, bank, customer receivables, inventory, machines |
| Liability | Credit | Supplier payables, tax payable, customer advances |
| Equity | Credit | Owner capital, retained earnings (drawings reduce it with a debit) |
| Income | Credit | Sales, machine service income, loading charges |
| Expense | Debit | Cost of goods sold, electricity, salaries, maintenance |

### Default chart of accounts (starting point, accountant to review)

```
1000 ASSETS
  1100 Cash in Hand – Main Counter
  1110 Petty Cash
  1200 Bank – (one account per bank account)
  1300 Accounts Receivable (Customers)        ← control account; customer khata is a sub-ledger of this
  1310 Cheques in Hand (PDCs received)
  1320 Employee Advances
  1400 Inventory
  1500 Input Sales Tax (if registered)
  1600 Machinery – Press Machines (at cost)
  1610 Accumulated Depreciation – Machinery
2000 LIABILITIES
  2100 Accounts Payable (Suppliers)           ← control account; supplier ledger is a sub-ledger
  2110 Cheques Issued – Not Yet Cleared
  2200 Customer Advances
  2300 Output Sales Tax Payable (if registered)
  2400 Salaries Payable
3000 EQUITY
  3100 Owner Capital
  3200 Owner Drawings
  3300 Retained Earnings
  3900 Opening Balance Equity (used only at go-live)
4000 INCOME
  4100 Sales – Iron Sheets
  4110 Sales – Trailer Parts
  4120 Sales – Hardware
  4190 Sales Returns & Discounts (contra-income)
  4200 Machine Service Income – Press 1 / Press 2 / Press 3
  4300 Other Income (loading, cutting, transport charged)
  4400 Scrap Sales
5000 COST OF SALES
  5100 Cost of Goods Sold
  5200 Inventory Shrinkage / Damage / Wastage
  5300 Stock Count Variance
6000 OPERATING EXPENSES
  6100 Electricity    6110 Rent    6120 Salaries & Wages    6130 Fuel
  6140 Transport Out  6150 Machine Maintenance – per machine 6160 Repairs
  6170 Bank Charges   6180 Depreciation   6190 Miscellaneous
  6900 Cash Over/Short
```

### Key definitions (so revenue is never shown as profit)

- **Revenue** = Sales income − returns − discounts.
- **Cost of goods sold (COGS)** = the weighted-average cost of the items sold, recorded at the moment of each sale.
- **Gross profit** = Revenue − COGS.
- **Net profit** = Gross profit + other income − operating expenses.
- **Cash received** = money actually collected. It is unrelated to profit: a credit sale is revenue with no cash, and collecting an old balance is cash with no revenue.
- **Outstanding credit** = Accounts receivable balance.

---

## 1. Purchasing products

**Today (assumed):** order by phone, goods arrive with the supplier's bill, the bill is recorded in a register, and the supplier is paid now or later. **[Q 5.1]**

**In IBMS, simple flow (Phase 2):**
1. Inventory manager creates a **Purchase Invoice** (draft): supplier, supplier's bill no., date, items, quantity (sheets **and** kg for catch-weight items), rate, discount, freight.
2. The system checks that this supplier hasn't already been billed with the same bill number.
3. Someone with permission **posts** the bill.

**Full flow (Phase 3+, if needed):** Purchase Order → Goods Received Note (GRN) → Purchase Invoice matched to the GRN.

**Stock effect on posting:** a `+` movement per line (qty in stock unit, plus kg for dual-unit items) into the chosen warehouse, at a unit cost that includes allocated freight. The product's **moving average cost** is recalculated:

```
new_avg_cost = (old_qty × old_avg_cost + received_qty × received_unit_cost) ÷ (old_qty + received_qty)
```

**Accounting effect (example: 100 sheets, Rs 500,000 + Rs 10,000 freight charged by the supplier on the bill):**

| Account | Debit | Credit |
|---|---|---|
| 1400 Inventory | 510,000 | |
| 2100 Accounts Payable – Supplier X | | 510,000 |

If freight is paid in cash to a transporter instead, there are two documents: the bill (Inventory 500,000 / AP 500,000) and a freight payment allocated to the stock (Inventory 10,000 / Cash 10,000). If sales tax applies and the business is registered, input tax goes to 1500 and does not become part of inventory cost.

**Controls:** supplier bill number unique per supplier; posting requires permission; a posted bill is never edited, only reversed by a debit note or cancellation with approval.

## 2. Receiving stock (when goods arrive separately from the bill)

1. A GRN records what physically arrived: quantities and actual weight.
2. **Stock effect:** `+` movement at the PO price (provisional cost).
3. **Accounting effect:** Debit Inventory / Credit **2150 Goods Received Not Invoiced** (a temporary liability).
4. When the bill arrives, it is matched against the GRN: Debit 2150 / Credit Accounts Payable. Any price difference adjusts inventory cost, or goes to COGS if the goods have already been sold.

> Only needed if goods and bills arrive separately or POs are used. If not, the simple flow above is enough. **[Q 5.1, 5.3]**

## 3. Selling products and generating invoices

1. The salesman opens **New Sale** (one screen), picks a customer (or "Walk-in"), and adds items by searching or scanning.
2. For each line the system shows the stock available, the default price, and the **last price this customer paid**.
3. Discounts within the salesman's limit are allowed. Above the limit, the invoice needs approval or an override PIN.
4. Payment section: amount received split across methods (cash, bank, cheque). The rest goes to credit.
5. **Post & Print**: one atomic database transaction:
   - takes the next invoice number,
   - writes the invoice and lines,
   - writes `−` stock movements, recording cost at the current average cost,
   - writes the journal entry,
   - writes any receipt for the amount paid.
6. The invoice prints (A4 or thermal) and can be shared by WhatsApp.

**Example:** credit sale of 10 sheets at Rs 6,000 = Rs 60,000; average cost Rs 5,100/sheet; customer pays Rs 20,000 cash now.

Stock: −10 sheets (and −kg), cost recorded on the movement = Rs 51,000.

| Account | Debit | Credit |
|---|---|---|
| 1300 Accounts Receivable – Customer A | 60,000 | |
| 4100 Sales – Iron Sheets | | 60,000 |
| 5100 COGS | 51,000 | |
| 1400 Inventory | | 51,000 |
| *Receipt (separate linked document):* | | |
| 1100 Cash | 20,000 | |
| 1300 Accounts Receivable – Customer A | | 20,000 |

Customer A's khata shows: Invoice +60,000, Receipt −20,000, balance +40,000.

> **Why route a cash sale through Receivables?** Even fully paid sales are posted as debit AR then credit AR. Every sale and payment then appears in the customer's history, and "amount paid at sale" and "paid later" follow exactly the same logic. For walk-in customers, a single "Walk-in Customer" account is used and always nets to zero.

**Controls:** stock check, credit-limit warning, discount limit, idempotency key, number generated only at posting (drafts have no invoice number).

## 4. Receiving customer payments

1. From the customer profile or **Receive Payment**: customer, amount, method, reference (cheque no., transaction ID), date.
2. Optional: allocate to specific invoices (oldest first by default). Unallocated money stays as an advance on account.
3. A receipt voucher is printed or shared.

**Accounting:** Debit Cash/Bank (or 1310 Cheques in Hand) / Credit 1300 AR – Customer.
**Stock:** none.

If the customer pays more than they owe, the balance simply goes negative (credit balance = we owe them). The khata shows this as an "Advance". It is never silently discarded.

## 5. Managing customer credit (khata)

- The balance is **never typed in**. It is always the sum of the customer's AR journal lines.
- **Credit limit:** when an invoice would push the balance above the limit, show a warning. Blocking needs owner approval (configurable).
- **Ageing:** with invoice allocation, each invoice is aged; without it, ageing uses FIFO (payments settle the oldest invoices first).
- **Reminders:** a WhatsApp message template with the balance and a statement link (Phase 5).
- **Bad debt write-off** (owner only): Debit 6195 Bad Debts / Credit AR. A recorded, approved document; the history is kept.
- **Cheque bounces:** the original receipt stays. A bounce document reverses it (Debit AR / Credit 1310), adds an optional bank-charge recovery, and the khata shows both lines.

## 6. Paying suppliers

1. **Pay Supplier**: supplier, amount, method, reference; optionally allocated to bills.
2. **Accounting:** Debit 2100 AP – Supplier / Credit Cash or Bank (or 2110 Cheques Issued until the cheque clears).
3. **Stock:** none.
4. Payments above a threshold can require owner approval.

## 7. Recording expenses

1. **New Expense**: category (maps to an expense account), amount, date, paid from (cash/bank), description, receipt photo, optional machine (for maintenance/fuel per machine).
2. **Accounting:** Debit expense account / Credit Cash or Bank.
3. **Unpaid expenses** (e.g. an electricity bill to be paid later): Debit Expense / Credit Accrued Expenses, then the payment clears it.
4. **Owner drawings are not expenses.** Money the owner takes home is Debit 3200 Drawings / Credit Cash. Mixing the two would make net profit wrong.

## 8. Managing machine jobs

The exact flow depends on Group 3 answers. The generic design covers both models:

1. **New Job**: customer, machine, description, pricing model (per hour/day/piece/kg/fixed), rate (default from machine or customer override), material owner (customer or Ittehad).
2. **Start**: status In Progress, start time logged. Time-based jobs can be paused and resumed, and each session is logged.
3. **Complete**: actual quantity/hours entered, amount calculated, status Completed.
4. **Invoice**: a service invoice is generated (can combine several jobs).
5. **Stock effect:** none if the customer brings material. If Ittehad supplies material, the job invoice also has material lines that reduce stock exactly as a sale does.
6. **Accounting (service invoice Rs 8,000 on Press 2):** Debit AR – Customer / Credit 4200 Machine Service Income – Press 2. Advances taken before the job: Debit Cash / Credit 2200 Customer Advances, applied to the invoice later.
7. **Maintenance:** a maintenance record with parts from stock (−stock, Debit 6150 Machine Maintenance – Press 2 / Credit Inventory), outside labour as an expense, and downtime hours for utilization.

**Profit per machine** = machine service income − that machine's maintenance, electricity (if metered) and operator cost. This is only accurate if costs are tagged to the machine when recorded, so the expense form has an optional "machine" field.

## 9. Returning products

### 9a. Customer returns goods (sales return / credit note)
1. Find the original invoice, choose lines and quantities to return (never more than sold minus already returned).
2. Condition: **resaleable** (back to stock) or **damaged** (to a "Damaged" location or written off).
3. Settlement: credit the khata, cash refund, or exchange (return + new invoice).
4. **Stock:** `+` movement at the **original sale's cost**, not today's average, so gross profit is reversed exactly.
5. **Accounting:** Debit 4190 Sales Returns / Credit AR (or Cash if refunded); Debit Inventory / Credit COGS at the original cost. If damaged and written off: Debit 5200 Shrinkage / Credit Inventory.
6. **Return without an invoice** (customer lost the bill): needs approval, uses the current average cost, and is flagged in reports.

### 9b. Returning goods to a supplier (debit note)
1. Choose the original purchase bill and lines.
2. **Stock:** `−` movement.
3. **Accounting:** Debit AP – Supplier / Credit Inventory (at the cost the goods currently carry). Any difference from the bill price goes to a purchase price variance account.

## 10. Correcting stock errors

**Principle:** stock is never "edited". Every correction is a new, explained, approved movement.

| Situation | Document | Stock | Accounting |
|---|---|---|---|
| Damaged goods found | Stock Adjustment, reason "Damage" | `−` | Dr 5200 Shrinkage / Cr Inventory |
| Wastage from cutting | Adjustment "Wastage" (or part of the cutting document) | `−` | Dr 5200 / Cr Inventory |
| Physical count differs | Stock Count → variance adjustment | `±` | Dr/Cr 5300 Count Variance / Inventory |
| Found stock | Adjustment "Found" | `+` at average cost | Dr Inventory / Cr 5300 |
| Wrong product on a posted sale | Sales return of the wrong item + new invoice for the right one | `+` / `−` | Reversal + new entry |
| Wrong quantity on a posted purchase | Debit note or supplementary bill | `±` | AP / Inventory |
| Scrap sold | Scrap sale invoice from the "Scrap" product | `−` (scrap kg) | Dr AR/Cash / Cr 4400 Scrap Sales |

Adjustments above a configurable value need owner approval. All adjustments appear on a dedicated report, which is the main tool for spotting theft.

### Cutting sheets (if confirmed in Q 2.3)
A **Conversion** document: consume 1 × 4×8 sheet (−1 sheet, −X kg) and produce 1 × 4×5 piece (sold immediately) and 1 × 4×3 remnant (+1 remnant item, +Y kg). Cost is split by weight, and any weight lost becomes wastage. Without this document, remnants are invisible stock and their value leaks.

## 11. Day close (added workflow)

1. At closing, the cashier counts physical cash by denomination.
2. The system shows expected cash: opening + cash receipts − cash payments − cash expenses.
3. Any difference goes to **6900 Cash Over/Short**, with a mandatory note, and is reported to the owner.
4. The day is marked closed. Later backdated cash entries for a closed day need approval.

## 12. Opening balances at go-live (added workflow)

The most important one-time workflow. If it's wrong, every khata is wrong from day one.

1. Choose a **cut-over date** (ideally the start of a month).
2. Import customers with their balances on the cut-over date, then suppliers with theirs, then stock (quantity + cost per product) from a physical count.
3. Enter cash, bank and other asset/liability balances.
4. All entries post against **3900 Opening Balance Equity**. The accountant then moves the net amount to Owner Capital.
5. Print every customer statement and verify it against the paper khata. Ideally, confirm with the major customers.
6. Run paper and IBMS in parallel for 2–4 weeks and reconcile daily.
