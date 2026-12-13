# Shop Workflows: Assessment and Implementation Plan

**Date:** 13 December 2026
**Status:** proposal, waiting for the owner's materials and decisions (section 7).

> **Update, 13 Dec 2026:** the owner approved starting the backend (D6). The first increment is built in [`backend/`](../backend/README.md): customers and khata, daily bills (records only), payments with allocation to chosen bills or oldest first, advances, reversal, duplicate protection and an audit log, on PostgreSQL. It uses the defaults for D1–D3 listed in the backend README. The screens are not connected to it yet.
**Read with:** [System architecture](../architecture/01-system-architecture.md) · [Frontend status](07-frontend-phase-1-status.md) · [Business workflows](02-business-workflows.md)

Ittehad keeps four physical books. IBMS should become their digital version, without turning the shop into a retail POS.

| Physical book | IBMS section | One-line purpose |
|---|---|---|
| Daily bill book (preprinted) | **Daily Bills** | Write the bill in IBMS, print it onto the same preprinted page |
| Customer khata notebooks | **Customer Khata** | Every bill, order and payment per customer, with photos of the originals |
| Cash in / cash out register | **Daily Cash Register** | End-of-day closing: opening + cash in − cash out = closing |
| Trailer-parts order book | **Large Orders** | Big multi-item orders with advances and later payments, kept apart from daily bills |

---

## 1. What IBMS has today

IBMS is currently a **frontend prototype**. Data lives in the browser tab and resets on reload. There is no database, no login and no file storage, and every figure is fictional sample data. Section 6 explains why that matters for this plan.

| Requested | Exists today? | Notes |
|---|---|---|
| Customer accounts with contact details | **Yes** | `/customers`, add/edit, phone duplicate check |
| Total bills, billed, received, outstanding per customer | **Yes** | Added on 13 Dec. The balance is always calculated, never typed in |
| Full transaction history with dates | **Yes** | Khata statement with running balance, print, CSV |
| Full / partial / no payment status per bill | **Yes** | Paid / Partially paid / Pending, shown on `/bills` and in the khata |
| Each payment stored separately; bill amount never changed | **Yes** | Payments are their own records. Bills are never edited by a payment |
| Choosing *which* bill a payment pays | **Partly** | A payment can be tied to one bill. Payments on account clear the oldest bills first (FIFO). There is no way to split one payment across chosen bills |
| Duplicate payment protection | **No** | Planned below |
| Creating a daily bill | **Partly, but the wrong kind** | "New Sale" is a POS screen tied to the product catalogue and stock. It does not match the shop's free-text bill book |
| Printing onto preprinted bill-book paper | **No** | The existing print is a newly designed A4/A5 invoice on blank paper. That is exactly what the owner does not want |
| Urdu text and right-to-left printing | **No** | The interface is English only; no Urdu font is bundled. The layout code is RTL-safe |
| Bill / order / khata page photographs | **No** | Only a "receipt on file" yes/no flag exists, on expenses |
| Daily cash closing | **Partly** | Cash accounts, a Cash Book report (opening, in, out, closing by day), expenses, bank deposits and owner drawings all exist. There is no closing screen, no physical cash count and no day lock |
| Customer cash payments reflected in cash, counted once | **Yes, in principle** | A cash payment posts once to the Cash account, so it shows in the cash book automatically. Bank and wallet payments go to bank accounts |
| Large trailer-parts order register | **No** | "Purchase orders" (to suppliers) and "machine jobs" are different things |
| Who entered or edited a record | **Partly** | Expenses store "recorded by". Nothing else does yet; real accountability needs logins (backend) |
| Dashboard: billed vs received vs outstanding | **Yes** | Added on 13 Dec |
| Dashboard: cash in / out / balance today, bank vs cash, recent orders | **No** | Planned below |

---

## 2. What needs to be added or changed

1. **Daily Bills becomes its own simple workflow.** This replaces "New Sale" for everyday use, which stays under *Other modules*.
   - A bill has free-text lines (Urdu or English description, quantity, unit, rate, amount), with no product catalogue and no stock.
   - Its number follows the bill book, and it links to a customer khata or a walk-in name.
   - It can carry "paid now" money and a photo of the original.
2. **Payments can be allocated to chosen bills and orders.**
   - One payment can be split across several bills.
   - Whatever is left over stays on the khata as an advance.
   - The default suggestion is oldest first.
3. **Photos and scans** can be attached to bills, orders, payments, khata notebook pages, cash register days and expenses. A phone camera upload should be enough.
4. **Daily Cash Register.**
   - The day's cash in and cash out are collected automatically from records already entered, plus manual "other" entries.
   - The owner enters the physical cash count.
   - The system shows any shortage or excess, then the day is closed and locked.
5. **Large Orders register**, separate from daily bills.
   - Each order has its own number series, many lines, advances and later payments, a status (booked, in progress, delivered, closed, cancelled) and photos of the order-book pages.
   - Orders appear in the customer's khata.
6. **Preprinted bill-book printing.** A layout that places text into the existing columns, with Urdu support, preview, test print and calibration (section 4).
7. **Dashboard additions.** Today's cash in and out, current cash in hand, bank and digital balances, today's transactions and recent large orders.
8. **Audit trail.** Who created, edited, cancelled or closed every record. Nothing is ever hard-deleted.

---

## 3. Proposed data structure and financial relationships

This follows the approved architecture: one PostgreSQL database, file attachments on a local volume, and encrypted off-site backups.

```mermaid
erDiagram
    CUSTOMER ||--o{ BILL : "is billed"
    CUSTOMER ||--o{ ORDER : "places"
    CUSTOMER ||--o{ PAYMENT : "pays"
    PAYMENT ||--o{ ALLOCATION : "is split into"
    ALLOCATION }o--|| BILL : "settles"
    ALLOCATION }o--|| ORDER : "settles"
    BILL ||--o{ BILL_LINE : has
    ORDER ||--o{ ORDER_LINE : has
    PAYMENT }o--|| MONEY_ACCOUNT : "lands in (cash / bank / wallet)"
    CASH_DAY ||--o{ CASH_ENTRY : "other cash in / out"
    EXPENSE }o--|| MONEY_ACCOUNT : "paid from"
    ATTACHMENT }o--o| BILL : "photo of"
    ATTACHMENT }o--o| ORDER : "photo of"
    ATTACHMENT }o--o| PAYMENT : "photo of"
    ATTACHMENT }o--o| CASH_DAY : "photo of"
```

**Main tables**

| Table | Key fields | Rules |
|---|---|---|
| `bills` | book series, bill number, date, customer *or* walk-in name, total, status (posted / cancelled), print count | The number is unique within its book series. The total is fixed once saved; a correction is a cancel and re-issue, with a reason |
| `bill_lines` | description (Urdu/English), qty, unit, rate, amount | amount = qty × rate, unless the owner wants rate-less lines |
| `orders` | order number (separate series), date, customer, status, expected delivery, total | Kept separate from bills; both feed the same khata |
| `order_lines` | part description, qty, rate, amount | |
| `payments` | date, customer, amount, method (cash / bank / JazzCash / EasyPaisa / cheque), money account, reference, entered by | One row per payment, never edited to change the amount |
| `payment_allocations` | payment, bill *or* order, amount | Sum of allocations ≤ payment amount. The unallocated part is an advance |
| `money_accounts` | Cash in shop, each bank account, each wallet | Already exists |
| `cash_days` | date, opening cash (= previous day's closing), counted cash, difference, status (open / closed), closed by and at | A closed day is locked. Re-opening needs the owner and a reason |
| `cash_entries` | date, direction (in / out), type (other income, owner withdrawal, cash expense, bank deposit…), amount, description, entered by | Only for cash that is not already recorded elsewhere |
| `attachments` | file, type, size, checksum, linked record, page number, caption, uploaded by and at | A duplicate upload is detected by checksum. Files are never served publicly |
| `audit_log` | who, when, what, before / after | Written for every create, edit, cancel and close |

**How the figures stay correct and are never double-counted**

- **Bill outstanding** = bill total − allocations to it − returns credited to it.
- **Customer balance** = opening balance + bills + order amounts due − payments + refunds.
- Partial payments never change the bill total.
- **Cash register cash in** = cash payments from `payments` (read from there, never typed again) + `cash_entries` "in".
- **Cash register cash out** = cash `expenses` + owner withdrawals and other `cash_entries` "out" + cash deposited into the bank.
- **Closing** = opening + cash in − cash out. This is compared with the physical count, and any difference is recorded rather than hidden.
- Bank transfers, wallet payments and cheques go to their own accounts, so they never inflate physical cash.
- **Duplicate payments:**
  - every save carries a one-time key, so a double-click cannot create two records;
  - a same-customer, same-amount, same-day payment triggers a warning before saving.
- **Large-order advances.** When booked, an order *may* be held as an advance, not revenue, until delivery. Whether to do that is decision D4 below.

---

## 4. How printing on the existing bill books can work

**Approach.** Print from the browser onto the preprinted page, so the shop needs no special software.

1. A **print layout** is set up once per bill-book design.
   - The paper size is entered in millimetres.
   - Every field gets a box measured from the top-left corner of the page: bill number, date, customer name, phone, each column of the item rows, total, amount in words, received, balance.
   - Each box also has a font, a size, left/right/centre alignment and a direction (Urdu right-to-left or English left-to-right).
   - Line items get a first-row position, a row height and a maximum number of rows.
2. **On-screen preview.** The scanned bill-book page is shown *behind* the text, so the operator can see exactly where everything will land. The scan itself is **never printed**.
3. **Test print.** The page can be printed on plain paper with optional guide marks, then laid over a real bill-book page against light. If it's off, global "move right/down by x mm" offsets fix the drift, and individual fields can be nudged.
4. **The real print** sends only the text, positioned in millimetres. The printer must be set to "actual size / 100%" with no added margins; IBMS will show this checklist.
5. **Long bills.** If a bill has more lines than the page has rows, IBMS warns and offers to continue on the next page. This depends on how the shop handles it today (question Q6).
6. **Records.** Every print is logged on the bill (who, when, how many copies). The saved bill is the master record; printing never changes it.

**Urdu support**

- An Urdu font is bundled with the app, so it works offline and needs no internet font service.
  - **Noto Nastaliq Urdu** is the traditional handwritten style and needs taller lines.
  - **Noto Naskh Arabic** is more compact and fits narrow columns better.
  - Both are free to use (SIL Open Font License).
- Each field can be set to right-to-left. Mixed Urdu text with English numbers is handled by the browser's standard text shaping.
- Amounts can be printed in Western digits (1,25,000) or Urdu digits (۱٬۲۵٬۰۰۰), and amount-in-words in Urdu or English.
- Typing Urdu uses the computer's Urdu keyboard (Windows or Android). IBMS can also keep a list of common item names in Urdu to pick from, to save typing.

**Printer realities that decide the design.** These are why I need the hardware details in section 6.

- **A bound bill book cannot be fed through most printers.** If pages are glued or stitched, the options are:
  - (a) tear-off pages printed one at a time;
  - (b) a loose-leaf or continuous version of the same printed design;
  - (c) a dot-matrix printer that takes the book page by page.
- **Carbon copies** (original + duplicate) need an impact **dot-matrix** printer. Laser and inkjet printers do not press through carbon.
- **Thermal receipt printers** cannot print onto bill-book paper at all.

---

## 5. Suggested order of work

| Step | What | Depends on |
|---|---|---|
| 1 | Payment allocation to chosen bills, duplicate-payment guard | Decision D2 |
| 2 | Daily Bills entry form (free-text lines, Urdu input, walk-in or khata, paid now) | D1, D3, Q1–Q4 |
| 3 | Large Orders register | D4, Q9–Q10 |
| 4 | Daily Cash Register and closing | D5, Q7–Q8 |
| 5 | Photos / scans on bills, orders, payments, cash days | **Backend storage (D6)** |
| 6 | Bill-book print layout, preview, calibration | Q1–Q6 materials and printer |
| 7 | Dashboard additions | Steps 2–4 |

Steps 1–4 can be built and tried in the prototype now. Step 5 can only be shown, not kept: a photo would disappear on reload.

---

## 6. The data problem: when does IBMS hold real records?

Today nothing is saved. Every customer, bill and figure is fictional, and closing the tab erases any change. The owner's goal, a *digital record book that replaces the paper registers*, requires:

- the backend and the PostgreSQL database;
- logins, so IBMS knows who entered what;
- file storage for photos;
- backups.

An earlier instruction said **not** to create the database yet. Until that changes, IBMS can show the workflows working, but it cannot hold the shop's real records. The fictional sample data stays only as a demonstration and would be removed before real use.

---

## 7. What I need from the owner

**Materials (photos or scans, flat, in good light, a ruler in the frame if possible)**

1. **Daily bill book:**
   - one blank page and two or three filled-in pages, including one bill with many items;
   - the page's exact size in mm;
   - whether it has carbon copies and how many.
2. **Customer khata notebook:** two or three pages, to see what columns are kept (date, bill no., amount, paid, balance, remarks).
3. **Cash in/out register:** two or three pages, including one day-end closing.
4. **Trailer-parts order book:** a blank page and two or three filled pages, including one with advances and later payments.
5. **Printer:** brand and model, type (dot-matrix / laser / inkjet / thermal), how paper is fed, and the computer and operating system it is connected to.

**Questions**

- **Q1.** Are bill-book numbers preprinted on each page? If so, IBMS should take the number from the book rather than make its own.
- **Q2.** Is there more than one bill book in use at the same time (two counters, or different series)?
- **Q3.** Which parts of a bill are written in Urdu: customer name, item descriptions, amount in words? Do staff type Urdu on a computer today?
- **Q4.** Does a bill carry quantity and rate for every line, or sometimes only a lump-sum amount?
- **Q5.** Can a bill-book page be torn out and fed through a printer, or is the book bound?
- **Q6.** What happens today when a bill has more items than one page holds?
- **Q7.** What counts as "opening cash" each morning: the previous night's closing, or a fresh count?
- **Q8.** Are owner withdrawals, supplier payments and expenses all written in the same cash register?
- **Q9.** For large orders: is the order total owed from the day it is booked, or only on delivery? Can orders be delivered in parts?
- **Q10.** Do large orders have their own preprinted numbers?
- **Q11.** Which people will use IBMS, and who may edit or cancel a bill or payment after saving?

**Decisions**

- **D1.** Should daily bills affect stock and profit, or be records only (amount billed and received)? My recommendation: records only for now. Stock can be linked later if wanted.
- **D2.** When a customer pays without naming a bill, should the payment clear the oldest bills first, or should staff always choose?
- **D3.** Should corrections to a saved bill be "cancel and re-issue with a reason" (my recommendation), or editable with a full history?
- **D4.** Should a large-order advance count as revenue when received, or only when the order is delivered? This needs the accountant's view.
- **D5.** Should a closed cash day be lockable so only the owner can reopen it?
- **D6.** Should backend and database work start now, so records become real and photos can be stored?
