import request from "supertest";
import { describe, expect, it } from "vitest";
import { products, stockMovements } from "../src/db/schema.js";
import { ADMIN, login, setup } from "./helpers.js";

const MILK = { name: "Milk", sku: "MLK-1", unit: "kg" };
const ANNA = { username: "Anna", password: "long-enough-password" };

async function withProduct() {
  const { app, db } = await setup({ now: () => new Date("2026-12-24T10:15:00.000Z") });
  const cookie = await login(app);
  const created = await request(app).post("/products").set("Cookie", cookie).send(MILK);
  return { app, db, cookie, productId: created.body.id as number };
}

const stockOf = async (app: Parameters<typeof request>[0], cookie: string) =>
  (await request(app).get("/products").set("Cookie", cookie)).body[0].stock;

describe("POST /products/:id/receipts", () => {
  it("records a receipt and answers 201 with the movement", async () => {
    const { app, cookie, productId } = await withProduct();
    const res = await request(app)
      .post(`/products/${productId}/receipts`)
      .set("Cookie", cookie)
      .send({ quantity: 2.5 });
    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      id: expect.any(Number),
      productId,
      type: "receipt",
      quantity: 2.5,
      worker: { id: expect.any(Number), username: ADMIN.username },
      createdAt: "2026-12-24T10:15:00.000Z",
    });
    expect(await stockOf(app, cookie)).toBe(2.5);
  });

  it("takes the worker from the session and ignores a client worker", async () => {
    const { app, cookie, productId } = await withProduct();
    const created = await request(app)
      .post("/workers")
      .set("Cookie", cookie)
      .send({ ...ANNA, role: "storekeeper" });
    const annaCookie = await login(app, ANNA);
    const res = await request(app)
      .post(`/products/${productId}/receipts`)
      .set("Cookie", annaCookie)
      .send({ quantity: 1 });
    expect(res.status).toBe(201);
    expect(res.body.worker).toEqual({ id: created.body.id, username: "Anna" });

    const forged = await request(app)
      .post(`/products/${productId}/receipts`)
      .set("Cookie", annaCookie)
      .send({ quantity: 1, worker: { id: 1 }, createdAt: "2000-01-01T00:00:00.000Z" });
    expect(forged.status).toBe(201);
    expect(forged.body.worker.id).toBe(created.body.id);
    expect(forged.body.createdAt).toBe("2026-12-24T10:15:00.000Z");
  });

  it("keeps fractional sums exact", async () => {
    const { app, cookie, productId } = await withProduct();
    for (const quantity of [0.1, 0.2]) {
      await request(app)
        .post(`/products/${productId}/receipts`)
        .set("Cookie", cookie)
        .send({ quantity });
    }
    expect(await stockOf(app, cookie)).toBe(0.3);
  });

  it("accepts the limits 0.001 and 1 000 000", async () => {
    const { app, cookie, productId } = await withProduct();
    for (const quantity of [0.001, 1_000_000]) {
      const res = await request(app)
        .post(`/products/${productId}/receipts`)
        .set("Cookie", cookie)
        .send({ quantity });
      expect(res.status).toBe(201);
    }
    expect(await stockOf(app, cookie)).toBe(1_000_000.001);
  });

  it.each([
    ["zero", { quantity: 0 }],
    ["negative", { quantity: -1 }],
    ["a string", { quantity: "2" }],
    ["null", { quantity: null }],
    ["a boolean", { quantity: true }],
    ["above 1 000 000", { quantity: 1_000_000.001 }],
    ["far above the limit", { quantity: 1e21 }],
    ["4 decimals", { quantity: 0.0001 }],
    ["4 decimals in a larger number", { quantity: 1.2345 }],
    ["a missing quantity", {}],
    ["an array body", [{ quantity: 1 }]],
  ])("answers 400 and changes nothing for %s", async (_label, body) => {
    const { app, db, cookie, productId } = await withProduct();
    const res = await request(app)
      .post(`/products/${productId}/receipts`)
      .set("Cookie", cookie)
      .send(body);
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "bad_request" });
    expect(await stockOf(app, cookie)).toBe(0);
    expect(db.select().from(stockMovements).all()).toEqual([]);
  });

  it("answers 400 for malformed JSON", async () => {
    const { app, cookie, productId } = await withProduct();
    const res = await request(app)
      .post(`/products/${productId}/receipts`)
      .set("Cookie", cookie)
      .set("Content-Type", "application/json")
      .send("{quantity:");
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "bad_request" });
  });

  it("answers 404 for an unknown product and stores nothing", async () => {
    const { app, db, cookie } = await withProduct();
    const res = await request(app)
      .post("/products/999/receipts")
      .set("Cookie", cookie)
      .send({ quantity: 1 });
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "not_found" });
    expect(db.select().from(stockMovements).all()).toEqual([]);
  });

  it.each(["abc", "0", "-1", "1.5", "01"])("answers 400 for the id %s", async (id) => {
    const { app, cookie } = await withProduct();
    const res = await request(app)
      .post(`/products/${id}/receipts`)
      .set("Cookie", cookie)
      .send({ quantity: 1 });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "bad_request" });
  });

  it("answers 401 without a session", async () => {
    const { app, productId } = await withProduct();
    const res = await request(app).post(`/products/${productId}/receipts`).send({ quantity: 1 });
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: "unauthorized" });
  });

  it("works for a storekeeper too", async () => {
    const { app, cookie, productId } = await withProduct();
    await request(app).post("/workers").set("Cookie", cookie).send({ ...ANNA, role: "storekeeper" });
    const annaCookie = await login(app, ANNA);
    const res = await request(app)
      .post(`/products/${productId}/receipts`)
      .set("Cookie", annaCookie)
      .send({ quantity: 3 });
    expect(res.status).toBe(201);
  });

  it("saves the stock change and the movement together", async () => {
    const { app, db, cookie, productId } = await withProduct();
    // A trigger makes the movement insert fail after the stock update ran.
    db.$client.exec(
      "CREATE TRIGGER fail_insert BEFORE INSERT ON stock_movements BEGIN SELECT RAISE(ABORT, 'boom'); END",
    );
    const res = await request(app)
      .post(`/products/${productId}/receipts`)
      .set("Cookie", cookie)
      .send({ quantity: 5 });
    expect(res.status).toBe(500);
    expect(db.select().from(products).all()[0]!.stockMilli).toBe(0);
  });
});
