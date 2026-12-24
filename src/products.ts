import type { Db } from "./db/client.js";
import { products } from "./db/schema.js";

export interface ProductView {
  id: number;
  name: string;
  sku: string;
  unit: string;
  stock: number;
}

export interface NewProduct {
  name: string;
  sku: string;
  unit: string;
}

type ProductRow = typeof products.$inferSelect;

function toView(row: ProductRow): ProductView {
  return {
    id: row.id,
    name: row.name,
    sku: row.sku,
    unit: row.unit,
    stock: row.stockMilli / 1000,
  };
}

/**
 * Creates a product with stock 0. Input must be validated and trimmed already.
 * Returns "sku_taken" when the SKU exists in any letter case.
 */
export function createProduct(
  db: Db,
  input: NewProduct,
  now: () => Date,
): ProductView | "sku_taken" {
  try {
    const [row] = db
      .insert(products)
      .values({
        name: input.name,
        sku: input.sku,
        skuLower: input.sku.toLowerCase(),
        unit: input.unit,
        createdAt: now(),
      })
      .returning()
      .all();
    return toView(row!);
  } catch (err) {
    if ((err as { code?: string }).code === "SQLITE_CONSTRAINT_UNIQUE") {
      return "sku_taken";
    }
    throw err;
  }
}

/** All products, sorted by name (case-insensitive, computed in code), then by id. */
export function listProducts(db: Db): ProductView[] {
  return db
    .select()
    .from(products)
    .all()
    .map((row) => ({ view: toView(row), key: row.name.toLowerCase() }))
    .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : a.view.id - b.view.id))
    .map((x) => x.view);
}

const MAX_NAME = 120;
const MAX_SKU = 40;
const MAX_UNIT = 16;

/**
 * Checks a create-product body. Returns the trimmed input, or undefined when the
 * body is invalid: unknown keys (including `stock`), wrong types, empty or too long text.
 */
export function parseNewProduct(body: unknown): NewProduct | undefined {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return undefined;
  const keys = Object.keys(body);
  if (keys.length !== 3 || !["name", "sku", "unit"].every((k) => keys.includes(k))) {
    return undefined;
  }
  const { name, sku, unit } = body as Record<string, unknown>;
  if (typeof name !== "string" || typeof sku !== "string" || typeof unit !== "string") {
    return undefined;
  }
  const input = { name: name.trim(), sku, unit: unit.trim() };
  if (input.name === "" || input.name.length > MAX_NAME) return undefined;
  if (input.sku === "" || input.sku.length > MAX_SKU || /\s/.test(input.sku)) return undefined;
  if (input.unit === "" || input.unit.length > MAX_UNIT) return undefined;
  return input;
}
