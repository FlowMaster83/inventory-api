import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  sqliteTable,
  text,
} from "drizzle-orm/sqlite-core";

export const workers = sqliteTable(
  "workers",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    username: text("username").notNull(),
    /** `username` in lower case. Computed in code, because SQLite `lower()` only knows ASCII. */
    usernameLower: text("username_lower").notNull().unique(),
    passwordHash: text("password_hash").notNull(),
    role: text("role", { enum: ["admin", "storekeeper"] }).notNull(),
    active: integer("active", { mode: "boolean" }).notNull().default(true),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [
    check("workers_role_check", sql`${t.role} in ('admin', 'storekeeper')`),
  ],
);

export const sessions = sqliteTable("sessions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  workerId: integer("worker_id")
    .notNull()
    .references(() => workers.id),
  tokenHash: text("token_hash").notNull().unique(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
});

export const products = sqliteTable(
  "products",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    name: text("name").notNull(),
    sku: text("sku").notNull(),
    /** `sku` in lower case. Computed in code, because SQLite `lower()` only knows ASCII. */
    skuLower: text("sku_lower").notNull().unique(),
    unit: text("unit").notNull(),
    /** Current stock in thousandths of a unit (ADR-0004). */
    stockMilli: integer("stock_milli").notNull().default(0),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [check("products_stock_milli_check", sql`${t.stockMilli} >= 0`)],
);

export const stockMovements = sqliteTable(
  "stock_movements",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id),
    type: text("type", { enum: ["receipt", "writeoff"] }).notNull(),
    /** Quantity in thousandths of a unit (ADR-0004). Always above 0. */
    quantityMilli: integer("quantity_milli").notNull(),
    workerId: integer("worker_id")
      .notNull()
      .references(() => workers.id),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [
    check("stock_movements_type_check", sql`${t.type} in ('receipt', 'writeoff')`),
    check("stock_movements_quantity_milli_check", sql`${t.quantityMilli} > 0`),
    index("stock_movements_product_id_idx").on(t.productId, t.id),
  ],
);
