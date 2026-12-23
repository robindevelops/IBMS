/**
 * Photo & PDF attachments for bills and payments against real PostgreSQL + temporary storage dir.
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Agent } from "supertest";
import type pg from "pg";
import { CASH_ACCOUNT, closeApp, getApp, key, loginAs, pool } from "./helpers.js";

let db: pg.Pool;
let owner: Agent;
let sales: Agent;
let tempStorage: string;

const TINY_PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53,
  0xde,
]);
const TINY_PDF = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n");

beforeAll(async () => {
  tempStorage = mkdtempSync(path.join(tmpdir(), "ibms-att-"));
  process.env.STORAGE_DIR = tempStorage;
  db = pool();
  await getApp();
  owner = await loginAs(db, "OWNER");
  sales = await loginAs(db, "SALES");
});

afterAll(async () => {
  await closeApp();
  await db.end();
  delete process.env.STORAGE_DIR;
  rmSync(tempStorage, { recursive: true, force: true });
});

async function makeBillAndPayment() {
  const c = await owner.post("/api/customers").send({ name: "Att Customer", partyType: "RETAIL" });
  const customerId = c.body.customer.id as string;
  const b = await owner
    .post("/api/bills")
    .set("Idempotency-Key", key())
    .send({
      customerId,
      date: "2026-12-20",
      lines: [{ description: "Iron pipe", amount: 5000 }],
    });
  const billId = b.body.bill.id as string;
  const p = await owner
    .post("/api/payments")
    .set("Idempotency-Key", key())
    .send({
      customerId,
      date: "2026-12-20",
      lines: [{ method: "CASH", accountId: CASH_ACCOUNT, amount: 2000 }],
      allocations: "auto",
    });
  const paymentId = p.body.payment.id as string;
  return { billId, paymentId };
}

describe("attachments", () => {
  it("uploads, lists, downloads, and soft-removes a photo on a bill and a PDF on a payment", async () => {
    const { billId, paymentId } = await makeBillAndPayment();

    const up1 = await sales.post("/api/attachments").send({
      entityType: "sales_invoice",
      entityId: billId,
      fileName: "paper-bill.png",
      mimeType: "image/png",
      dataBase64: `data:image/png;base64,${TINY_PNG.toString("base64")}`,
      caption: "Page 12 of bill book",
    });
    expect(up1.status, JSON.stringify(up1.body)).toBe(201);
    const attId = up1.body.attachment.id as string;
    expect(up1.body.attachment.sizeBytes).toBe(TINY_PNG.length);
    expect(up1.body.attachment.caption).toBe("Page 12 of bill book");

    const list1 = await sales.get(`/api/attachments?entityType=sales_invoice&entityId=${billId}`);
    expect(list1.status).toBe(200);
    expect(list1.body.attachments).toHaveLength(1);

    const fileRes = await sales.get(`/api/attachments/${attId}/file`);
    expect(fileRes.status).toBe(200);
    expect(fileRes.headers["content-type"]).toContain("image/png");
    expect(Buffer.compare(fileRes.body, TINY_PNG)).toBe(0);

    // Sales cannot remove attachments
    const salesRemove = await sales.post(`/api/attachments/${attId}/remove`).send({ reason: "Wrong photo" });
    expect(salesRemove.status).toBe(403);

    // Owner hides it with a reason; row and file remain
    const ownerRemove = await owner.post(`/api/attachments/${attId}/remove`).send({ reason: "Blurry scan, re-uploaded" });
    expect(ownerRemove.status).toBe(204);

    const listAfter = await owner.get(`/api/attachments?entityType=sales_invoice&entityId=${billId}`);
    expect(listAfter.body.attachments).toHaveLength(0);
    const listAll = await owner.get(`/api/attachments?entityType=sales_invoice&entityId=${billId}&includeRemoved=true`);
    expect(listAll.body.attachments).toHaveLength(1);
    expect(listAll.body.attachments[0].removeReason).toBe("Blurry scan, re-uploaded");

    // Payment PDF upload
    const up2 = await sales.post("/api/attachments").send({
      entityType: "payment",
      entityId: paymentId,
      fileName: "bank-slip.pdf",
      mimeType: "application/pdf",
      dataBase64: TINY_PDF.toString("base64"),
      caption: "Meezan transfer receipt",
    });
    expect(up2.status).toBe(201);
    const pdfRes = await owner.get(`/api/attachments/${up2.body.attachment.id}/file`);
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers["content-type"]).toContain("application/pdf");
  });

  it("rejects mismatched magic bytes and non-existent entities", async () => {
    const { billId } = await makeBillAndPayment();
    const fakePng = await owner.post("/api/attachments").send({
      entityType: "sales_invoice",
      entityId: billId,
      fileName: "fake.png",
      mimeType: "image/png",
      dataBase64: Buffer.from("not actually a png").toString("base64"),
    });
    expect(fakePng.status).toBe(422);
    expect(fakePng.body.code).toBe("BAD_FILE");

    const missing = await owner.post("/api/attachments").send({
      entityType: "sales_invoice",
      entityId: "00000000-0000-7000-8000-000000009999",
      fileName: "x.png",
      mimeType: "image/png",
      dataBase64: TINY_PNG.toString("base64"),
    });
    expect(missing.status).toBe(404);
  });
});
