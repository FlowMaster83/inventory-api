import { sql } from "drizzle-orm";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { products, stockMovements } from "../src/db/schema.js";
import { ADMIN, login, setup } from "./helpers.js";

const MILK = { name: "Milk", sku: "MLK-1", unit: "kg" };
const ANNA = { username: "Anna", password: "long-enough-password" };

async function withProduct(stock?: number) {
  const { app, db } = await setup({ now: () => new Date("2026-12-24T10:15:00.000Z") });
  const cookie = await login(app);
  const created = await request(app).post("/products").set("Cookie", cookie).send(MILK);
  const productId = created.body.id as number;
  if (stock !== undefined) {
    await request(app)
      .post(`/products/${productId}/receipts`)
      .set("Cookie", cookie)
      .send({ quantity: stock });
  }
  return { app, db, cookie, productId };
}

const stockOf = async (app: Parameters<typeof request>[0], cookie: string) =>
  (await request(app).get("/products").set("Cookie", cookie)).body[0].stock;

const writeoff = (
  app: Parameters<typeof request>[0],
  cookie: string,
  id: number | string,
  body: unknown,
) => request(app).post(`/products/${id}/writeoffs`).set("Cookie", cookie).send(body as object);

describe("POST /products/:id/writeoffs", () => {
  it("records a write-off, answers 201 with the movement and lowers the stock", async () => {
    const { app, cookie, productId } = await withProduct(5);
    const res = await writeoff(app, cookie, productId, { quantity: 2 });
    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      id: expect.any(Number),
      productId,
      type: "writeoff",
      quantity: 2,
      worker: { id: expect.any(Number), username: ADMIN.username },
      createdAt: "2026-12-24T10:15:00.000Z",
    });
    expect(await stockOf(app, cookie)).toBe(3);
  });

  it("allows a write-off equal to the stock and leaves stock 0", async () => {
    const { app, cookie, productId } = await withProduct(2.5);
    const res = await writeoff(app, cookie, productId, { quantity: 2.5 });
    expect(res.status).toBe(201);
    expect(await stockOf(app, cookie)).toBe(0);
  });

  it("refuses a write-off larger than the stock and changes nothing", async () => {
    const { app, db, cookie, productId } = await withProduct(3);
    const res = await writeoff(app, cookie, productId, { quantity: 10 });
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: "insufficient_stock" });
    expect(await stockOf(app, cookie)).toBe(3);
    expect(db.select().from(stockMovements).all()).toHaveLength(1);
  });

  it("refuses a write-off that is one thousandth above the stock", async () => {
    const { app, cookie, productId } = await withProduct(0.3);
    const res = await writeoff(app, cookie, productId, { quantity: 0.301 });
    expect(res.status).toBe(409);
    expect(await stockOf(app, cookie)).toBe(0.3);
  });

  it("refuses any write-off from a product with stock 0", async () => {
    const { app, cookie, productId } = await withProduct();
    const res = await writeoff(app, cookie, productId, { quantity: 0.001 });
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: "insufficient_stock" });
  });

  it("keeps fractional sums exact", async () => {
    const { app, cookie, productId } = await withProduct(0.3);
    await writeoff(app, cookie, productId, { quantity: 0.1 });
    await writeoff(app, cookie, productId, { quantity: 0.2 });
    expect(await stockOf(app, cookie)).toBe(0);
  });

  it("takes the worker from the session", async () => {
    const { app, cookie, productId } = await withProduct(5);
    const created = await request(app)
      .post("/workers")
      .set("Cookie", cookie)
      .send({ ...ANNA, role: "storekeeper" });
    const annaCookie = await login(app, ANNA);
    const res = await writeoff(app, annaCookie, productId, {
      quantity: 1,
      worker: { id: 1 },
      createdAt: "2000-01-01T00:00:00.000Z",
    });
    expect(res.status).toBe(201);
    expect(res.body.worker).toEqual({ id: created.body.id, username: "Anna" });
    expect(res.body.createdAt).toBe("2026-12-24T10:15:00.000Z");
  });

  it.each([
    ["zero", { quantity: 0 }],
    ["negative", { quantity: -1 }],
    ["a string", { quantity: "2" }],
    ["null", { quantity: null }],
    ["a boolean", { quantity: true }],
    ["above 1 000 000", { quantity: 1_000_000.001 }],
    ["4 decimals", { quantity: 0.0001 }],
    ["a missing quantity", {}],
    ["an array body", [{ quantity: 1 }]],
  ])("answers 400 and changes nothing for %s", async (_label, body) => {
    const { app, db, cookie, productId } = await withProduct(5);
    const res = await writeoff(app, cookie, productId, body);
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "bad_request" });
    expect(await stockOf(app, cookie)).toBe(5);
    expect(db.select().from(stockMovements).all()).toHaveLength(1);
  });

  it("answers 404 for an unknown product and stores nothing", async () => {
    const { app, db, cookie } = await withProduct(5);
    const res = await writeoff(app, cookie, 999, { quantity: 1 });
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "not_found" });
    expect(db.select().from(stockMovements).all()).toHaveLength(1);
  });

  it.each(["abc", "0", "-1", "1.5", "01"])("answers 400 for the id %s", async (id) => {
    const { app, cookie } = await withProduct(5);
    const res = await writeoff(app, cookie, id, { quantity: 1 });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "bad_request" });
  });

  it("answers 401 without a session", async () => {
    const { app, productId } = await withProduct(5);
    const res = await request(app).post(`/products/${productId}/writeoffs`).send({ quantity: 1 });
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: "unauthorized" });
  });

  it("works for a storekeeper too", async () => {
    const { app, cookie, productId } = await withProduct(5);
    await request(app).post("/workers").set("Cookie", cookie).send({ ...ANNA, role: "storekeeper" });
    const annaCookie = await login(app, ANNA);
    const res = await writeoff(app, annaCookie, productId, { quantity: 1 });
    expect(res.status).toBe(201);
  });

  it("saves the stock change and the movement together", async () => {
    const { app, db, cookie, productId } = await withProduct(5);
    // A trigger makes the movement insert fail after the stock update ran.
    db.$client.exec(
      "CREATE TRIGGER fail_insert BEFORE INSERT ON stock_movements BEGIN SELECT RAISE(ABORT, 'boom'); END",
    );
    const res = await writeoff(app, cookie, productId, { quantity: 2 });
    expect(res.status).toBe(500);
    expect(db.select().from(products).all()[0]!.stockMilli).toBe(5000);
  });
});

describe("stock consistency", () => {
  it("keeps the stock equal to receipts minus write-offs", async () => {
    const { app, db, cookie, productId } = await withProduct();
    const series: ["receipts" | "writeoffs", number][] = [
      ["receipts", 10.5],
      ["writeoffs", 0.1],
      ["receipts", 0.2],
      ["writeoffs", 3.333],
      ["writeoffs", 100],
      ["receipts", 1],
      ["writeoffs", 8.267],
    ];
    for (const [kind, quantity] of series) {
      await request(app)
        .post(`/products/${productId}/${kind}`)
        .set("Cookie", cookie)
        .send({ quantity });
    }
    const movements = db.select().from(stockMovements).all();
    const sum = movements.reduce(
      (acc, m) => acc + (m.type === "receipt" ? m.quantityMilli : -m.quantityMilli),
      0,
    );
    expect(movements).toHaveLength(6); // the write-off of 100 was refused
    expect(await stockOf(app, cookie)).toBe(sum / 1000);
    expect(sum).toBe(10500 - 100 + 200 - 3333 + 1000 - 8267);
  });
});

describe("database CHECK (second barrier)", () => {
  it("refuses a change that would make stock negative", async () => {
    const { db, productId } = await withProduct(1);
    let error: unknown;
    try {
      db.run(sql`UPDATE products SET stock_milli = stock_milli - 2000 WHERE id = ${productId}`);
    } catch (e) {
      error = e;
    }
    // Drizzle wraps the SQLite error and keeps the original in `cause`.
    expect((error as Error | undefined)?.cause).toMatchObject({
      message: expect.stringMatching(/CHECK constraint failed/),
    });
    expect(db.select().from(products).all()[0]!.stockMilli).toBe(1000);
  });
});
