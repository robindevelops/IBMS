# FBR and Tax Research (Pakistan)

**Research date:** 7 December 2026
**Status:** preliminary. **This is not tax advice.** Every point marked *unverified* must be confirmed against the official SRO text or by Ittehad's tax consultant before any design decision depends on it.

## 1. Why this matters

FBR integration isn't a feature we can add however we like. Pakistan currently has **two separate electronic reporting regimes**, and whether either applies depends on Ittehad's legal status. That status is still unknown (Questions 1.1–1.4).

| Regime | Who it applies to | What it requires |
|---|---|---|
| **Digital Invoicing (DI)** for sales-tax-registered persons | Registered persons notified under Chapter XIV of the Sales Tax Rules 2006 | Every sales tax invoice sent to FBR in real time through a licensed integrator |
| **Tier-1 Retailer POS integration** | Retailers who meet the Tier-1 definition | POS connected to FBR; each receipt carries an FBR invoice number and QR code |

## 2. Digital Invoicing: verified facts (from FBR's official FAQ)

Source: [FBR Digital Invoicing FAQs](https://fbr.gov.pk/faqs/173967/173969), read 7 Dec 2026.

- Under **S.R.O. 709(I)/2025 dated 22 April 2025**, e-invoicing is mandatory for corporate and non-corporate **sales tax registered persons**.
- Deadlines in that SRO: corporate registered persons by **1 June 2025**, non-corporate by **1 July 2025**. Both have passed.
- Integration of any POS/ERP/invoicing software **must go through a licensed integrator holding a valid FBR licence**. Under Rule 150XF (Chapter XIV, Sales Tax Rules 2006), **PRAL** acts as a licensed integrator and offers integration **free of charge on demand**.
- The FAQ doesn't describe any route for self-developed software to connect to FBR directly without a licensed integrator.
- Integrators may charge configuration fees within limits set by a sales tax general order. FBR itself charges no fee.
- Digital invoices are required for all sales reported in **Annexure-C** of the sales tax return.
- Cancellations and corrections are handled with **debit/credit notes under Section 9** of the Sales Tax Act, not by deleting invoices.
- Penalties for failing to integrate fall under **Section 33** of the Sales Tax Act 1990.
- Technical documentation exists as "Technical Documentation for DI API V1.12" on FBR's [DI technical assistance page](https://fbr.gov.pk/di-technical-assistance/173967/173970). *Not yet reviewed in detail.* It must be read before designing the integration.
- The FAQ itself states that the Act and Rules prevail over the FAQ.

## 3. Digital Invoicing: unverified (third-party sources only)

- Coverage was reportedly widened to **all** registered persons by later SROs (**S.R.O. 1413(I)/2025** and **S.R.O. 1852(I)/2025** are cited), with final dates reported as late 2025. Sources disagree on the exact dates. ([Tallied](https://tallied.pk/blog/fbr-digital-invoicing.html), [dinvoice.pk](https://dinvoice.pk/guides/fbr-digital-invoicing-deadlines/), [BACO](https://bacoconsultants.com/blogs/fbr-digital-invoicing-2026-registration-integration-penalties))
- **Conclusion:** if Ittehad is sales tax registered, it should assume DI is **already mandatory**.

## 4. Tier-1 retailer POS integration: unverified

- Several third-party guides say the **Finance Act 2026** changed the Tier-1 definition (section 2(43A) of the Sales Tax Act), reportedly moving away from shop-area tests toward a turnover threshold. Sources disagree on the criteria and on the section numbers for the POS obligation. ([Switcher](https://www.switchertechno.com/tier-1-retailer-pakistan-finance-act-2026/), [BACO](https://bacoconsultants.com/blogs/fbr-pos-integration-tier-1-retailers-2026), [TaxBuddy](https://www.taxbuddyumair.com/articles/tier-1-retailer-pos-integration/))
- **Action:** the tax consultant must check the current section 2(43A) against Ittehad's turnover and business type. Ittehad is a "wholesaler-cum-retailer", which is one of the categories these guides mention.

## 5. Relevant to future manufacturing (iron and steel)

If Ittehad later manufactures iron and steel products, a different and stricter regime applies:
- **S.R.O. 1245(I)/2026**: fixed sales tax for steel melters, re-rollers and composite units based on electricity consumption ([FBR SRO PDF](https://download1.fbr.gov.pk/SROs/202673118749830SRO1245OF2026.pdf), [ProPakistani](https://propakistani.pk/2026/10/29/fbr-launches-new-tax-rules-for-self-sufficient-steel-businesses/)).
- **S.R.O. 880(I)/2026**: electronic production monitoring for registered manufacturers of iron and steel, among others ([FBR SRO PDF](https://download1.fbr.gov.pk/SROs/2026520185111289SRO880.pdf)).
- Input tax restrictions on certain steel HS codes for melters/re-rollers ([VATupdate](https://www.vatupdate.com/2026/09/30/fbr-adds-steel-hs-codes-to-input-tax-restriction-list/)).

Pressing or fabricating customers' material on the press machines probably isn't "manufacturing" in this sense. A consultant should still confirm whether machine services attract **provincial sales tax on services** (e.g. PRA in Punjab, SRB in Sindh, KPRA, BRA), which depends on the province. *Not yet researched, because the province is unknown.*

## 6. What this means for IBMS design

Regardless of the answers, the following are cheap now and expensive later, so they are built into the core:

1. **Tax rules are data, not code.** Tax types, rates, effective dates, and which products/customers they apply to live in tables. Each invoice line stores a snapshot of the rate applied.
2. **HS code and FBR-specific fields** on products (HS code, UoM code, sale type) and parties (NTN/CNIC, STRN, province, registration status). Optional and hidden until enabled.
3. **Immutable invoices with credit/debit notes**, which DI requires anyway (Section 9).
4. **An "FBR integration" adapter module with an outbox table:** posting an invoice writes a pending FBR submission row in the same transaction. A background worker sends it to the integrator/PRAL API, stores the returned FBR invoice number and QR data, and retries on failure. The shop can keep billing when FBR or the internet is slow. Invoices get their FBR number when the worker succeeds. *Whether the law allows a delay, and how long, must be checked against the rules and API documentation.*
5. **Seller and buyer registration details** captured at the invoice level as a snapshot.

## 7. Recommendation

1. **Before Phase 2 design is final:** answer Q1.1–1.4 with the tax consultant.
2. **If registered for sales tax:** contact PRAL (free integration) or a licensed integrator early. Read the DI API v1.12 documentation and the DI user manual. Make DI integration part of the go-live scope. Until IBMS is integrated, keep using whatever compliant invoicing the business uses today. **IBMS will not be described as "FBR compliant" until a licensed integration is live and verified.**
3. **If not registered:** build the hooks above and leave the integration disabled.
