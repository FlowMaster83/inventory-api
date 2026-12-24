import { eq, sql } from "drizzle-orm";
import type { Db } from "./db/client.js";
import { products, stockMovements } from "./db/schema.js";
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
