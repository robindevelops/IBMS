import { rs } from "@/lib/api/money";
import type { Bill } from "@/lib/api/types";
import { formatDate, formatNumber } from "@/lib/domain/format";
import { SHOP_PROFILE as SHOP } from "./print/shop-profile";

/**
 * Turns a phone number as people write it in Pakistan into WhatsApp's international form
 * (digits only, no "+"): "0300-1234567" → "923001234567". Returns null when it can't be a
 * WhatsApp number.
 */
export function whatsappNumber(input: string): string | null {
  let d = input.replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.length === 11 && d.startsWith("03")) d = `92${d.slice(1)}`;
  else if (d.length === 10 && d.startsWith("3")) d = `92${d}`;
  if (d.startsWith("92")) return /^923\d{9}$/.test(d) ? d : null;
  // any other number starting with 0 is a Pakistani landline, which has no WhatsApp
  if (d.startsWith("0")) return null;
  // a number from another country, already with its country code
  return d.length >= 10 && d.length <= 15 ? d : null;
}

function amt(value: string): string {
  const n = rs(value);
  return formatNumber(n, Number.isInteger(n) ? 0 : 2);
}
function qtyText(v: string | null): string {
  if (v === null) return "";
  const n = Number(v);
  return Number.isFinite(n) ? formatNumber(n, Number.isInteger(n) ? 0 : 3).replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "") : v;
}

/** The bill as a WhatsApp message. *text* is bold in WhatsApp. */
export function billMessage(b: Bill, khataBalance: string | null): string {
  const out: string[] = [];
  out.push(`*${SHOP.nameEn} IRON & HARDWARE STORE*`);
  out.push(`${SHOP.nameUrduMain} ${SHOP.nameUrduSub}`);
  out.push("");
  out.push(`*Bill ${b.number}*${b.bookRef ? ` (book no. ${b.bookRef})` : ""}`);
  out.push(`Date: ${formatDate(b.date)}`);
  out.push(`Customer: ${b.customerName}`);
  if (b.status === "CANCELLED") out.push("*This bill was CANCELLED*");
  out.push("");
  for (const l of b.lines) {
    const detail = l.qty !== null && l.rate !== null ? ` — ${qtyText(l.qty)}${l.unit ? ` ${l.unit}` : ""} × ${qtyText(l.rate)}` : "";
    out.push(`${l.lineNo}. ${l.description}${detail} = Rs ${amt(l.amount)}`);
  }
  out.push("");
  if (rs(b.discount) > 0 || rs(b.charges) > 0) out.push(`Subtotal: Rs ${amt(b.subtotal)}`);
  if (rs(b.discount) > 0) out.push(`Discount: − Rs ${amt(b.discount)}`);
  if (rs(b.charges) > 0) out.push(`Charges: Rs ${amt(b.charges)}`);
  out.push(`*Total: Rs ${amt(b.total)}*`);
  if (b.status === "POSTED") {
    out.push(`Received: Rs ${amt(b.paid)}`);
    out.push(rs(b.pending) > 0 ? `*Remaining on this bill: Rs ${amt(b.pending)}*` : "Fully paid ✓");
  }
  if (khataBalance !== null) {
    const bal = rs(khataBalance);
    out.push(bal > 0 ? `*Total balance in your khata: Rs ${amt(khataBalance)}*` : bal < 0 ? `Advance with us: Rs ${formatNumber(-bal, Number.isInteger(bal) ? 0 : 2)}` : "Your khata is clear ✓");
  }
  out.push("");
  out.push(`Shukriya · شکریہ`);
  out.push(SHOP.phones.map((p) => p.number).join(" · "));
  return out.join("\n");
}

/** Short text sent with the picture, so the chat shows the amounts even before the picture is opened. */
export function billCaption(b: Bill, khataBalance: string | null): string {
  const parts = [`${SHOP.nameEn} · Bill ${b.number} · ${formatDate(b.date)}`, `Total Rs ${amt(b.total)}`];
  if (b.status === "POSTED") parts.push(rs(b.pending) > 0 ? `Remaining Rs ${amt(b.pending)}` : "Paid ✓");
  if (khataBalance !== null && rs(khataBalance) > 0) parts.push(`Khata balance Rs ${amt(khataBalance)}`);
  return parts.join(" · ");
}
