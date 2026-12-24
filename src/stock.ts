import { and, desc, eq, gte, lt, sql } from "drizzle-orm";
import type { Db } from "./db/client.js";
import { products, stockMovements, workers } from "./db/schema.js";
import type { WorkerView } from "./workers.js";

const MAX_QUANTITY = 1_000_000;

export interface MovementView {
  id: number;
  productId: number;
  type: "receipt" | "writeoff";
  quantity: number;
  worker: { id: number; username: string };
  createdAt: string;
}

/**
 * Checks a movement body and returns the quantity in thousandths. Returns
 * undefined when `quantity` is not a number above 0, is above 1 000 000, or
 * has more than 3 digits after the decimal point.
 */
export function parseQuantityMilli(body: unknown): number | undefined {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return undefined;
  const { quantity } = body as Record<string, unknown>;
  if (typeof quantity !== "number" || !Number.isFinite(quantity)) return undefined;
  if (quantity <= 0 || quantity > MAX_QUANTITY) return undefined;
  const milli = Math.round(quantity * 1000);
  // A value that is not an exact number of thousandths would lose precision.
  if (milli < 1 || milli / 1000 !== quantity) return undefined;
  return milli;
}

/**
 * Adds stock and stores the receipt in one transaction.
 * Returns undefined when no product has this id.
 */
export function recordReceipt(
  db: Db,
  productId: number,
  quantityMilli: number,
  worker: WorkerView,
  now: () => Date,
): MovementView | undefined {
  return db.transaction((tx) => {
    const updated = tx
      .update(products)
      .set({ stockMilli: sql`${products.stockMilli} + ${quantityMilli}` })
      .where(eq(products.id, productId))
      .returning({ id: products.id })
      .all();
    if (updated.length === 0) return undefined;
    const [row] = tx
      .insert(stockMovements)
      .values({
        productId,
        type: "receipt",
        quantityMilli,
        workerId: worker.id,
        createdAt: now(),
      })
      .returning()
      .all();
    return {
      id: row!.id,
      productId,
      type: "receipt",
      quantity: quantityMilli / 1000,
      worker: { id: worker.id, username: worker.username },
      createdAt: row!.createdAt.toISOString(),
    };
  });
}

/**
 * Lowers stock and stores the write-off in one transaction. The stock check is
 * part of the UPDATE, so nothing can come between the check and the change.
 * Returns "not_found" when no product has this id, and "insufficient_stock"
 * when the quantity is above the stock. Nothing is stored in both cases.
 */
export function recordWriteoff(
  db: Db,
  productId: number,
  quantityMilli: number,
  worker: WorkerView,
  now: () => Date,
): MovementView | "not_found" | "insufficient_stock" {
  return db.transaction((tx) => {
    const updated = tx
      .update(products)
      .set({ stockMilli: sql`${products.stockMilli} - ${quantityMilli}` })
      .where(and(eq(products.id, productId), gte(products.stockMilli, quantityMilli)))
      .returning({ id: products.id })
      .all();
    if (updated.length === 0) {
      const exists = tx
        .select({ id: products.id })
        .from(products)
        .where(eq(products.id, productId))
        .get();
      return exists ? "insufficient_stock" : "not_found";
    }
    const [row] = tx
      .insert(stockMovements)
      .values({
        productId,
        type: "writeoff",
        quantityMilli,
        workerId: worker.id,
        createdAt: now(),
      })
      .returning()
      .all();
    return {
      id: row!.id,
      productId,
      type: "writeoff",
      quantity: quantityMilli / 1000,
      worker: { id: worker.id, username: worker.username },
      createdAt: row!.createdAt.toISOString(),
    };
  });
}

const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 200;

/**
 * Reads `limit` and `before` from a query. Each must be a single string with a
 * positive integer; `limit` is at most 200. Returns undefined for a bad value.
 */
export function parseHistoryQuery(
  query: Record<string, unknown>,
): { limit: number; before: number | undefined } | undefined {
  const parse = (value: unknown): number | undefined | null => {
    if (value === undefined) return undefined;
    if (typeof value !== "string" || !/^[1-9]\d*$/.test(value)) return null;
    const n = Number(value);
    return Number.isSafeInteger(n) ? n : null;
  };
  const limit = parse(query.limit);
  const before = parse(query.before);
  if (limit === null || before === null) return undefined;
  if (limit !== undefined && limit > MAX_PAGE_SIZE) return undefined;
  return { limit: limit ?? DEFAULT_PAGE_SIZE, before };
}

/**
 * One page of the movements of a product, newest first (by id). `nextBefore` is
 * the id of the last item when more items exist, otherwise null. Returns
 * "not_found" when no product has this id.
 */
export function listMovements(
  db: Db,
  productId: number,
  limit: number,
  before: number | undefined,
): { items: MovementView[]; nextBefore: number | null } | "not_found" {
  const exists = db
    .select({ id: products.id })
    .from(products)
    .where(eq(products.id, productId))
    .get();
  if (!exists) return "not_found";
  const rows = db
    .select({
      id: stockMovements.id,
      type: stockMovements.type,
      quantityMilli: stockMovements.quantityMilli,
      createdAt: stockMovements.createdAt,
      workerId: workers.id,
      username: workers.username,
    })
    .from(stockMovements)
    .innerJoin(workers, eq(workers.id, stockMovements.workerId))
    .where(
      and(
        eq(stockMovements.productId, productId),
        before === undefined ? undefined : lt(stockMovements.id, before),
      ),
    )
    .orderBy(desc(stockMovements.id))
    .limit(limit + 1)
    .all();
  const items = rows.slice(0, limit).map((row) => ({
    id: row.id,
    productId,
    type: row.type,
    quantity: row.quantityMilli / 1000,
    worker: { id: row.workerId, username: row.username },
    createdAt: row.createdAt.toISOString(),
  }));
  return { items, nextBefore: rows.length > limit ? items[items.length - 1]!.id : null };
}
