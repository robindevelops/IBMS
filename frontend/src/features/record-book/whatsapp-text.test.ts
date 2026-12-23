import { describe, expect, it } from "vitest";
import type { Bill } from "@/lib/api/types";
import { billMessage, khataReminderMessage, khataStatementMessage, whatsappNumber } from "./whatsapp-text";

describe("whatsappNumber", () => {
  it("turns Pakistani mobile numbers into WhatsApp's form", () => {
    expect(whatsappNumber("0300-1234567")).toBe("923001234567");
    expect(whatsappNumber("0300 123 4567")).toBe("923001234567");
    expect(whatsappNumber("+92 300 1234567")).toBe("923001234567");
    expect(whatsappNumber("0092-300-1234567")).toBe("923001234567");
    expect(whatsappNumber("3001234567")).toBe("923001234567");
  });
  it("refuses numbers that can't be a mobile", () => {
    expect(whatsappNumber("")).toBeNull();
    expect(whatsappNumber("0300-12345")).toBeNull();
    expect(whatsappNumber("042-35761234")).toBeNull(); // landline
    expect(whatsappNumber("92421234567")).toBeNull();
  });
  it("keeps a foreign number that already has its country code", () => {
    expect(whatsappNumber("+971 50 123 4567")).toBe("971501234567");
  });
});

describe("billMessage", () => {
  const bill = {
    id: "x", number: "26-0007", bookRef: "1201", status: "POSTED", date: "2026-12-14", customerId: "c", customerName: "Test Customer", customerPhone: null, isWalkIn: false,
    subtotal: "3000.00", discount: "200.00", charges: "0.00", total: "2800.00", paid: "1000.00", pending: "1800.00", paymentState: "PARTIAL",
    notes: null, cancelReason: null, cancelledAt: null, createdAt: "", revision: 1, editedAt: null, history: [], payments: [],
    lines: [
      { lineNo: 1, description: "Angle 2x2", qty: "2", unit: "pcs", rate: "1250", amount: "2500.00" },
      { lineNo: 2, description: "Cutting", qty: null, unit: null, rate: null, amount: "500.00" },
    ],
  } as unknown as Bill;

  it("lists every line and the amounts exactly as on the bill", () => {
    const m = billMessage(bill, "5300.00");
    expect(m).toContain("*Bill 26-0007* (book no. 1201)");
    expect(m).toContain("1. Angle 2x2 — 2 pcs × 1,250 = Rs 2,500");
    expect(m).toContain("2. Cutting = Rs 500");
    expect(m).toContain("Discount: − Rs 200");
    expect(m).toContain("*Total: Rs 2,800*");
    expect(m).toContain("Received: Rs 1,000");
    expect(m).toContain("*Remaining on this bill: Rs 1,800*");
    expect(m).toContain("*Total balance in your khata: Rs 5,300*");
  });
  it("leaves out the khata line for walk-in bills and says when a bill is paid", () => {
    const m = billMessage({ ...bill, paid: "2800.00", pending: "0.00" }, null);
    expect(m).toContain("Fully paid ✓");
    expect(m).not.toContain("khata");
  });
});

describe("khataReminderMessage & khataStatementMessage", () => {
  it("formats a payment reminder with balance and unpaid bills", () => {
    const m = khataReminderMessage({
      customerName: "Al-Fatah Welding",
      balance: "45000.00",
      asOfDate: "2026-12-20",
      openBills: [
        { number: "26-0010", bookRef: "412", date: "2026-12-10", pending: "30000.00" },
        { number: "26-0014", bookRef: null, date: "2026-12-18", pending: "15000.00" },
      ],
    });
    expect(m).toContain("Al-Fatah Welding");
    expect(m).toContain("*Total balance due: Rs 45,000*");
    expect(m).toContain("Bill 26-0010 (book 412)");
    expect(m).toContain("Rs 15,000");
  });

  it("formats a khata statement with summary and recent entries", () => {
    const m = khataStatementMessage({
      customerName: "Al-Fatah Welding",
      asOfDate: "2026-12-20",
      opening: "10000.00",
      billed: "50000.00",
      received: "15000.00",
      balance: "45000.00",
      entries: [
        { date: "2026-12-01", type: "OPENING", documentNumber: null, debit: "10000.00", credit: "0.00", balance: "10000.00" },
        { date: "2026-12-10", type: "SALES_INVOICE", documentNumber: "26-0010", debit: "50000.00", credit: "0.00", balance: "60000.00" },
        { date: "2026-12-15", type: "PAYMENT", documentNumber: "RCV-2026-0001", debit: "0.00", credit: "15000.00", balance: "45000.00" },
      ],
    });
    expect(m).toContain("*Khata Statement — Al-Fatah Welding*");
    expect(m).toContain("Opening balance: Rs 10,000");
    expect(m).toContain("*Balance due: Rs 45,000*");
    expect(m).toContain("Bill 26-0010 (+Rs 50,000)");
    expect(m).toContain("Payment RCV-2026-0001 (−Rs 15,000)");
  });
});
