import { describe, expect, it } from "vitest";
import { CNIC_PATTERN, PHONE_PATTERN } from "./parties";

describe("party validation patterns", () => {
  it("accepts Pakistani mobile and landline numbers", () => {
    for (const p of ["0300-5551234", "03005551234", "042-35761234", "0423 5761234"]) expect(PHONE_PATTERN.test(p), p).toBe(true);
    for (const p of ["300-5551234", "0300-55", "+92300555123x", ""]) expect(PHONE_PATTERN.test(p), p).toBe(false);
  });
  it("accepts CNIC with or without dashes", () => {
    expect(CNIC_PATTERN.test("35202-1234567-1")).toBe(true);
    expect(CNIC_PATTERN.test("3520212345671")).toBe(true);
    expect(CNIC_PATTERN.test("35202-123456-1")).toBe(false);
  });
});
