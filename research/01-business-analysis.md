# Task 1: Business Analysis

## 1. Summary

Ittehad Iron & Hardware Store is not a typical retail shop. Over about 10 years it has combined four different business models under one roof:

| Business model | What it looks like at Ittehad | Why it matters for software |
|---|---|---|
| **Industrial material trading** | Iron sheets bought from suppliers and sold by sheet and/or by weight | Products have dimensions and weight. Prices move with steel rates. One sheet can be cut into pieces |
| **Retail and wholesale** | Walk-in buyers, regular customers and probably bulk buyers such as trailer body makers | Different prices per customer, cash and credit sales, quick billing at the counter |
| **Parts distribution** | 22-wheeler trailer body parts | Many SKUs, part numbers, possibly brands, compatibility and slow-moving stock |
| **Machine services** | Three press machines used by other people for their work | A service business: jobs, time or quantity based charges, machine maintenance, utilization |

On top of all four runs a **credit (khata) business**: many customers buy now and pay later, and the shop probably also buys on credit from suppliers. In Pakistani trade, the khata is often the most valuable record the business has, because it shows who owes what. It also has the most potential for disputes.

The future goal (manufacturing, distribution, industrial expansion) means the design must leave room for production, multiple locations and more staff. It must not build those features now.

## 2. What we know (stated in the brief)

### Business facts
- Name: Ittehad Iron & Hardware Store; about 10 years in operation; located in Pakistan.
- Sells iron sheets, 22-wheeler trailer body parts, and other iron and hardware products.
- Buys from suppliers and sells to regular and new customers.
- Owns three press machines that "are used by other people for their work".
- Wants to expand into manufacturing, distribution and larger industrial operations.

### Product facts
- Products have physical attributes: thickness, width, length, weight, material type.
- Units vary by product: pieces, sheets, kg, tons, feet, inches, meters, others.
- At least some products (iron sheets) are counted in one unit (sheets) and also tracked by weight (kg).

### Financial facts
- Customers buy on credit and pay partially; the khata is critical.
- Suppliers are owed money; the shop needs to know exactly how much.
- Expenses include electricity, salaries, transport, rent, machine maintenance, repairs and fuel.
- Payment methods include at least cash and bank.

### Ownership and technical intentions
- Full ownership of code, data and hosting; no dependence on a POS subscription for core operations.
- Preferred stack: Next.js, React, TypeScript, Tailwind, shadcn/ui, PostgreSQL, Docker on a Linux VPS.
- The builder is a Computer Science student who wants a real business product, not a student project.

## 3. What we do not know (and must not assume)

Each gap below changes the design. The questions themselves are in [02-open-questions.md](02-open-questions.md), grouped and prioritized.

### 3.1 Legal and tax status (highest impact)
- **Is the business registered for sales tax (STRN)?** If it is, FBR digital invoicing through a licensed integrator is already mandatory (see [03-fbr-and-tax-research.md](03-fbr-and-tax-research.md)), so it becomes a launch requirement, not a future feature.
- Is the business a sole proprietorship, a partnership (AOP) or a company? This decides how owner capital and drawings are accounted for, and which tax rules apply.
- Does it file income tax returns with NTN? Is it treated as a retailer, wholesaler, or both?
- Which taxes appear on today's invoices, if any (sales tax, further tax, withholding)?

### 3.2 How iron sheets are actually sold (highest impact on inventory design)
- Are sheets priced **per sheet**, **per kg**, or either depending on the customer?
- Is the weight on the invoice **theoretical** (from thickness × width × length × steel density) or **actually weighed** (scale or kanta)?
- **Are sheets cut to size?** If a 4×8 sheet is cut and 4×5 is sold, what happens to the remaining 4×3 offcut? Is it sold later as a remnant, sold as scrap, or thrown away?
- Do the same products come in grades or origins (local, imported, galvanized, MS, GP, etc.) with different prices?
- How often do purchase and selling rates change? Daily, like steel market rates?

### 3.3 The press machines (highest uncertainty)
"Used by other people for their work" can mean two very different businesses:
- **Machine rental:** the customer or their worker operates the machine; Ittehad charges by the hour, day or month.
- **Job work:** Ittehad's operator presses the customer's material; Ittehad charges per piece, per kg/ton or per job.

We also don't know:
- Who supplies the material: always the customer, or sometimes Ittehad (which would be a sale plus a service)?
- Whether operators are Ittehad employees and how they are paid (salary, per job, commission).
- Whether electricity is metered per machine.
- What the machines are (hydraulic press, press brake, power press) and their capacity.

### 3.4 Operations and people
- How many people will use the system, and in which roles? How many counters/computers?
- Is there one location or several (shop, godown/warehouse, machine shed)?
- How is stock stored and how often is it counted?
- Who decides prices and discounts? Can salesmen give discounts, and up to what limit?
- Are goods delivered by the shop, and are loading/transport charges billed to customers?
- Are there delivery challans or gate passes separate from invoices?

### 3.5 Money and payments
- **Post-dated cheques (PDCs):** are cheques received from customers or given to suppliers? These are common in Pakistani trade and need a dedicated register (received → deposited → cleared/bounced).
- Which banks, and which digital methods (IBFT, Raast, JazzCash, Easypaisa)?
- Are owner withdrawals (drawings) taken from the shop cash?
- Are there employee advances or loans?
- Do customers have credit limits, and how are overdue customers followed up today?

### 3.6 Existing records and data migration
- Where do records live today: paper khata registers, Excel, an existing POS, or a mix?
- How many customers, suppliers and products are there (roughly)?
- Do opening balances for all customers and suppliers exist in one place, and do both sides agree on them?
- Is there a recent physical stock count?

### 3.7 Infrastructure
- **How reliable are internet and electricity at the shop?** Load-shedding and outages decide whether a cloud-only system is acceptable or whether we need a local server or offline fallback.
- What computers, printers (A4 laser? 80mm thermal?) and phones are available?
- Who will maintain the system after it is built?

## 4. Critical observations (where the brief needs challenging)

1. **"Almost every operation in one platform" is the biggest project risk.** The brief lists nine major modules and nineteen extra features. A single developer building all of it before first use would take well over a year, and the family would get nothing until the end. The roadmap instead delivers a **usable core in about 4–6 months**: products, stock, sales, purchases, payments and khata. The rest is added in later releases.

2. **The khata is the real product.** If the digital khata is wrong once, the family will go back to the register and the system will be abandoned. Financial accuracy and data migration (opening balances) matter more than the dashboard or charts.

3. **Inventory for steel is harder than it looks.** Dual units (sheets and kg), theoretical versus actual weight, cutting and offcuts, and daily price changes are exactly where generic POS systems fail. They must be understood (Group 2 of the questions) before the product table is designed.

4. **The press machine module may be a separate business line.** It should have its own revenue accounts, costs and reports, so the family can see whether the machines are profitable on their own.

5. **FBR is a legal question, not a feature.** If the business is sales tax registered, digital invoicing is a legal obligation today, and the integration has to go through a licensed integrator or PRAL. The software can't simply "send invoices to FBR" on its own. If the business isn't registered, the system stays FBR-ready but doesn't integrate.

6. **Internet and power reliability may decide the architecture.** A shop that can't bill during an outage will go back to paper. This has to be answered before choosing between cloud and on-premise hosting.

7. **Full ownership has a cost.** Owning the code means owning security updates, backups, server bills and bug fixes for years. The design has to stay simple enough for one developer to maintain.

## 5. Proposed module map (to be confirmed)

Modules in the brief, plus modules the analysis shows are needed:

| Module | In brief? | Why needed |
|---|---|---|
| Dashboard | Yes | Daily overview |
| Products & Inventory | Yes | Core |
| Sales & Billing | Yes | Core |
| Customers & Khata | Yes | Core |
| Suppliers | Yes | Core |
| Purchasing | Yes | Core |
| Accounts & Finance | Yes | Core |
| Press Machines | Yes | Separate revenue line |
| Reports | Yes | Decision-making |
| **Cheque register (PDCs)** | No (added) | Cheques are a primary credit instrument in Pakistani trade; bounced cheques must reverse ledger entries |
| **Quotations / estimates** | No (added) | Industrial buyers usually ask for rates before buying |
| **Delivery challans / gate passes** | No (added, to confirm) | Goods often leave in several trips against one invoice |
| **Day close / cash closing** | No (added) | Physical cash is counted against system cash every evening |
| **Opening balances & data import** | Partly | Go-live is impossible without it |
| **Owner capital & drawings** | No (added) | Without it, cash taken by owners shows as missing money or as an expense |
| Users, roles, approvals, audit | Yes (Part 3/6) | Control and trust |
| Employees (basic) | Part 3 | Salaries and advances first; full payroll later |
| Manufacturing (BOM, production) | Future | Only when manufacturing begins |
