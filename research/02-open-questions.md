# Open Questions for the Ittehad Family

These questions are grouped so they can be answered one group at a time. **Groups 1–3 block the database design.** Groups 4–7 can be answered in parallel with early development.

Write answers directly under each question, or answer in chat. "Don't know yet" is a valid answer: the design will then keep that area configurable.

---

## Group 1: Legal, tax and setup (blocks: FBR scope, accounting setup, hosting)

1. Is the business registered for **sales tax** (does it have an STRN, and does it file monthly sales tax returns)?
2. Is it a sole proprietorship, a partnership, or a registered company? Who are the owners?
3. Does the business have an **NTN**, and does it file income tax returns? Does an accountant or tax consultant handle this?
4. Do any of your current invoices show tax? If yes, which tax and at what rate?
5. How reliable are **internet and electricity** at the shop? Roughly how many hours a week are you without internet? Is there a UPS or generator?
6. How many people will use the system at the same time, and how many computers or counters are there?

## Group 2: Iron sheets and products (blocks: product and stock tables)

1. When you sell an iron sheet, is the price **per sheet**, **per kg**, or does it depend on the customer?
2. Is weight on the bill **calculated** (from size and thickness) or **actually weighed** on a scale or kanta?
3. Do you **cut sheets** to size? If so, what happens to leftover pieces: sold later, sold as scrap, or thrown away?
4. Do the same sheet sizes come in different grades or types (MS, GP, galvanized, imported, local) at different prices?
5. How often do your purchase and selling rates change: daily, weekly, or rarely?
6. Roughly how many **different products** (sizes count separately) do you stock? Over 100? Over 1,000?
7. Do trailer body parts have manufacturer part numbers or brands that customers ask for?
8. Where is stock kept: only the shop, or also a separate godown? How many locations?

## Group 3: Press machines (blocks: machine module design)

1. When "other people use" a machine, who operates it: their worker or your operator?
2. How do you charge: per hour, per day, per piece, per kg/ton, per job, or a mix?
3. Does the customer always bring their own material, or do you sometimes supply material too?
4. Are machine operators your employees? How are they paid (salary, per job, share)?
5. What type of machines are they, and do they have their own electricity meters?
6. Do machine customers also buy from the shop and share one khata, or are they separate customers?

## Group 4: Sales, credit and prices

1. Who decides selling prices? Can salesmen give discounts? Up to what limit?
2. Do some customers get **fixed special rates**? How many such customers?
3. Do customers have **credit limits**? What happens when a customer goes over?
4. Do you give or receive **post-dated cheques**? Roughly how many per month?
5. Which payment methods do customers use (cash, cheque, bank transfer, Raast, JazzCash, Easypaisa)?
6. Do you deliver goods? Do you charge customers for loading, cutting or transport?
7. Can one invoice be delivered in several trips (needs delivery challans)?
8. How are returns handled today: refund cash, adjust in khata, or exchange?

## Group 5: Purchasing and suppliers

1. Do you send formal purchase orders to suppliers, or order by phone and record the bill when goods arrive?
2. Who pays transport/freight on purchases, and should it be added to the product's cost?
3. Do suppliers sometimes send different quantities or weights than ordered or billed?
4. Roughly how many active suppliers do you have?

## Group 6: Existing records and migration

1. Where are your records today: paper registers, Excel, another software, or a mix?
2. Roughly how many customers have outstanding balances? How many suppliers do you owe?
3. Are you confident in today's balances for every customer and supplier? Do the customers agree with them?
4. When was stock last physically counted?
5. What go-live date would make sense: start of a month? start of a financial year (1 July)?

## Group 7: People, control and money flow

1. Which family members and employees will use the system, and what does each one do?
2. Who should approve: invoice cancellations, discounts above a limit, stock adjustments, price changes?
3. Do owners take cash from the shop for personal or household use? (This must be recorded as drawings, not expenses.)
4. Do employees receive salary advances or loans?
5. Who will look after the server and backups once the system is live?
