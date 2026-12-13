import {
  Body,
  Controller,
  Get,
  Injectable,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from "@nestjs/common";
import { and, asc, eq, ilike, or, sql } from "drizzle-orm";
import { z } from "zod";
import { InjectDb, type Db } from "../../platform/database/database.module.js";
import { products } from "../../platform/database/schema/index.js";
import { AppError, notFound, parse } from "../../platform/http/errors.js";
import {
  actorOf,
  RequirePermission,
  type AuthedRequest,
} from "../../platform/iam/auth.js";
import { AuditService, type Actor } from "../../platform/platform-services.js";
import { uuidv7 } from "../../platform/uuid.js";
import { uuidSchema } from "../parties/customers.js";

const rateSchema = z
  .union([z.string(), z.number()])
  .transform((v) => String(v).trim())
  .refine(
    (v) => /^\d+(\.\d{1,6})?$/.test(v),
    "Use a positive number with at most 6 decimals",
  );

const fields = {
  name: z.string().trim().min(1, "Enter the item name").max(120),
  nameUr: z.string().trim().max(120).nullish(),
  size: z.string().trim().max(60).nullish(),
  unit: z.string().trim().min(1).max(20),
  rate: rateSchema.nullish(),
  isActive: z.boolean(),
};
const createSchema = z.object({
  ...fields,
  unit: fields.unit.default("kg"),
  isActive: fields.isActive.default(true),
});
const updateSchema = z
  .object({ version: z.number().int().min(1), ...fields })
  .partial({
    name: true,
    nameUr: true,
    size: true,
    unit: true,
    rate: true,
    isActive: true,
  });
const listSchema = z.object({
  q: z.string().trim().max(100).optional(),
  all: z.enum(["true", "false"]).optional(),
});

const columns = {
  id: products.id,
  name: products.name,
  nameUr: products.nameUr,
  size: products.size,
  unit: products.unit,
  rate: products.rate,
  rateUpdatedAt: products.rateUpdatedAt,
  isActive: products.isActive,
  version: products.version,
};

/** The shop's item list: what can be picked on a bill, with today's rate. Stock is not tracked. */
@Injectable()
export class ProductsService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly audit: AuditService,
  ) {}

  async list(query: unknown) {
    const q = parse(listSchema, query);
    const f = [];
    if (q.all !== "true") f.push(eq(products.isActive, true));
    if (q.q) {
      const like = `%${q.q.replace(/[%_\\]/g, "\\$&")}%`;
      f.push(
        or(
          ilike(products.name, like),
          ilike(products.nameUr, like),
          ilike(products.size, like),
          sql`(${products.name} || ' ' || coalesce(${products.size}, '')) ilike ${like}`,
        )!,
      );
    }
    const rows = await this.db
      .select(columns)
      .from(products)
      .where(f.length ? and(...f) : undefined)
      .orderBy(asc(products.sortOrder), asc(products.name), asc(products.size));
    return { products: rows };
  }

  async getById(id: string) {
    const [row] = await this.db
      .select(columns)
      .from(products)
      .where(eq(products.id, id));
    if (!row) throw notFound("Item");
    return row;
  }

  async create(actor: Actor, body: unknown) {
    const input = parse(createSchema, body);
    const id = uuidv7();
    const [{ max }] = (
      await this.db.execute<{ max: number }>(
        sql`select coalesce(max(sort_order), 0) + 10 as max from products`,
      )
    ).rows as [{ max: number }];
    try {
      await this.db.transaction(async (tx) => {
        await tx.insert(products).values({
          id,
          name: input.name,
          nameUr: input.nameUr || null,
          size: input.size || null,
          unit: input.unit,
          rate: input.rate ?? null,
          rateUpdatedAt: input.rate ? new Date() : null,
          isActive: input.isActive,
          sortOrder: Number(max),
        });
        await this.audit.log(tx, actor, "ITEM_ADDED", "product", id, input);
      });
    } catch (e) {
      if (
        (e as { cause?: { code?: string } }).cause?.code === "23505" ||
        (e as { code?: string }).code === "23505"
      ) {
        throw new AppError(
          409,
          "DUPLICATE_ITEM",
          "This item with this size is already in the list",
        );
      }
      throw e;
    }
    return this.getById(id);
  }

  async update(actor: Actor, id: string, body: unknown) {
    const input = parse(updateSchema, body);
    const before = await this.getById(id);
    const patch: Partial<typeof products.$inferInsert> = {
      version: before.version + 1,
      updatedAt: new Date(),
    };
    if (input.name !== undefined) patch.name = input.name;
    if (input.nameUr !== undefined) patch.nameUr = input.nameUr || null;
    if (input.size !== undefined) patch.size = input.size || null;
    if (input.unit !== undefined) patch.unit = input.unit;
    if (input.isActive !== undefined) patch.isActive = input.isActive;
    if (input.rate !== undefined) {
      patch.rate = input.rate ?? null;
      if (Number(input.rate ?? -1) !== Number(before.rate ?? -1))
        patch.rateUpdatedAt = new Date();
    }
    let updated;
    try {
      updated = await this.db.transaction(async (tx) => {
        const rows = await tx
          .update(products)
          .set(patch)
          .where(and(eq(products.id, id), eq(products.version, input.version)))
          .returning({ id: products.id });
        if (rows.length)
          await this.audit.log(
            tx,
            actor,
            "ITEM_UPDATED",
            "product",
            id,
            input,
            before,
          );
        return rows;
      });
    } catch (e) {
      if (
        (e as { cause?: { code?: string } }).cause?.code === "23505" ||
        (e as { code?: string }).code === "23505"
      ) {
        throw new AppError(
          409,
          "DUPLICATE_ITEM",
          "This item with this size is already in the list",
        );
      }
      throw e;
    }
    if (!updated.length)
      throw new AppError(
        409,
        "EDIT_CONFLICT",
        "Someone else changed this item. Reload and try again.",
      );
    return this.getById(id);
  }
}

@Controller("products")
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  @RequirePermission("products.view")
  @Get()
  list(@Query() query: unknown) {
    return this.productsService.list(query);
  }

  @RequirePermission("products.manage")
  @Post()
  async create(@Body() body: unknown, @Req() req: AuthedRequest) {
    return { product: await this.productsService.create(actorOf(req), body) };
  }

  @RequirePermission("products.manage")
  @Patch(":id")
  async update(
    @Param("id") id: string,
    @Body() body: unknown,
    @Req() req: AuthedRequest,
  ) {
    return {
      product: await this.productsService.update(
        actorOf(req),
        parse(uuidSchema, id),
        body,
      ),
    };
  }
}
