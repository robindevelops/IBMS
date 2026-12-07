import type { PartyType } from "@/types/domain";

export const PARTY_TYPE_LABELS: Record<PartyType, string> = {
  RETAIL: "Retail",
  WHOLESALE: "Wholesale / dealer",
  TRAILER_MAKER: "Trailer body maker",
  WORKSHOP: "Workshop",
  MACHINE_CLIENT: "Press machine client",
  CONTRACTOR: "Contractor",
};

/** Pakistani mobile (03XX-XXXXXXX) or landline (0XX-XXXXXXX…). Dashes and spaces are optional. */
export const PHONE_PATTERN = /^0\d{2,3}[-\s]?\d{6,8}$/;

/** CNIC: 13 digits, written 12345-1234567-1. */
export const CNIC_PATTERN = /^\d{5}-?\d{7}-?\d$/;

export function normalisePhone(v: string): string {
  return v.replace(/[\s-]/g, "");
}
