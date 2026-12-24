import request from "supertest";
import { describe, expect, it } from "vitest";
import { ADMIN, login, setup } from "./helpers.js";

const MILK = { name: "Milk", sku: "MLK-1", unit: "kg" };
const BREAD = { name: "Bread", sku: "BRD-1", unit: "pcs" };
const ANNA = { username: "Anna", password: "long-enough-password" };

type App = Parameters<typeof request>[0];

async function withProduct() {
  const { app, db } = await setup({ now: () => new Date("2026-12-24T10:15:00.000Z") });
  const cookie = await login(app);
  const created = await request(app).post("/products").set("Cookie", cookie).send(MILK);
  return { app, db, cookie, productId: created.body.id as number };
}

const record = (
  app: App,
  cookie: string,
  productId: number,
  kind: "receipts" | "writeoffs",
  quantity: number,
) =>
  request(app)
    .post(`/products/${productId}/${kind}`)
    .set("Cookie", cookie)
    .send({ quantity });

const history = (app: App, cookie: string, id: number | string, query = "") =>
  request(app).get(`/products/${id}/movements${query}`).set("Cookie", cookie);

describe("GET /products/:id/movements", () => {
  it("lists movements newest first with type, quantity, time and author", async () => {
    const { app, cookie, productId } = await withProduct();
    const first = await record(app, cookie, productId, "receipts", 5);
    const second = await record(app, cookie, productId, "writeoffs", 1.5);
    const res = await history(app, cookie, productId);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      items: [
        {
          id: second.body.id,
          productId,
          type: "writeoff",
          quantity: 1.5,
          worker: { id: expect.any(Number), username: ADMIN.username },
          createdAt: "2026-12-24T10:15:00.000Z",
        },
        {
          id: first.body.id,
          productId,
          type: "receipt",
          quantity: 5,
          worker: { id: expect.any(Number), username: ADMIN.username },
          createdAt: "2026-12-24T10:15:00.000Z",
        },
      ],
      nextBefore: null,
    });
  });

  it("answers an empty page for a product without movements", async () => {
    const { app, cookie, productId } = await withProduct();
    const res = await history(app, cookie, productId);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ items: [], nextBefore: null });
  });

  it("shows only the movements of this product", async () => {
    const { app, cookie, productId } = await withProduct();
    const bread = await request(app).post("/products").set("Cookie", cookie).send(BREAD);
    await record(app, cookie, productId, "receipts", 5);
    await record(app, cookie, bread.body.id, "receipts", 7);
    const res = await history(app, cookie, productId);
    expect(res.body.items).toHaveLength(1);
    expect(res.body.items[0].productId).toBe(productId);
    expect(res.body.items[0].quantity).toBe(5);
  });

  it("shows the author of each movement, also for a deactivated worker", async () => {
    const { app, cookie, productId } = await withProduct();
    const anna = await request(app)
      .post("/workers")
      .set("Cookie", cookie)
      .send({ ...ANNA, role: "storekeeper" });
    const annaCookie = await login(app, ANNA);
    await record(app, annaCookie, productId, "receipts", 2);
    await record(app, cookie, productId, "receipts", 3);
    const off = await request(app)
      .post(`/workers/${anna.body.id}/deactivate`)
      .set("Cookie", cookie);
    expect(off.status).toBeLessThan(300);
    const res = await history(app, cookie, productId);
    expect(res.body.items.map((m: { worker: unknown }) => m.worker)).toEqual([
      { id: expect.any(Number), username: ADMIN.username },
      { id: anna.body.id, username: "Anna" },
    ]);
  });

  describe("paging", () => {
    async function withFive() {
      const ctx = await withProduct();
      const ids: number[] = [];
      for (let i = 1; i <= 5; i++) {
        const r = await record(ctx.app, ctx.cookie, ctx.productId, "receipts", i);
        ids.push(r.body.id);
      }
      return { ...ctx, ids };
    }

    it("limits the page and gives nextBefore when more items exist", async () => {
      const { app, cookie, productId, ids } = await withFive();
      const res = await history(app, cookie, productId, "?limit=2");
      expect(res.body.items.map((m: { id: number }) => m.id)).toEqual([ids[4], ids[3]]);
      expect(res.body.nextBefore).toBe(ids[3]);
    });

    it("gives the next page with before and ends with nextBefore null", async () => {
      const { app, cookie, productId, ids } = await withFive();
      const page2 = await history(app, cookie, productId, `?limit=2&before=${ids[3]}`);
      expect(page2.body.items.map((m: { id: number }) => m.id)).toEqual([ids[2], ids[1]]);
      expect(page2.body.nextBefore).toBe(ids[1]);
      const page3 = await history(app, cookie, productId, `?limit=2&before=${ids[1]}`);
      expect(page3.body.items.map((m: { id: number }) => m.id)).toEqual([ids[0]]);
      expect(page3.body.nextBefore).toBeNull();
    });

    it("gives nextBefore null when the page holds exactly the last items", async () => {
      const { app, cookie, productId } = await withFive();
      const res = await history(app, cookie, productId, "?limit=5");
      expect(res.body.items).toHaveLength(5);
      expect(res.body.nextBefore).toBeNull();
    });

    it("uses limit 50 by default", async () => {
      const { app, cookie, productId } = await withProduct();
      for (let i = 0; i < 51; i++) await record(app, cookie, productId, "receipts", 1);
      const res = await history(app, cookie, productId);
      expect(res.body.items).toHaveLength(50);
      expect(res.body.nextBefore).toBe(res.body.items[49].id);
    });

    it("accepts the limits 1 and 200", async () => {
      const { app, cookie, productId } = await withFive();
      expect((await history(app, cookie, productId, "?limit=1")).status).toBe(200);
      expect((await history(app, cookie, productId, "?limit=200")).status).toBe(200);
    });

    it.each(["0", "201", "-1", "1.5", "abc", "", "1e1", "2&limit=3"])(
      "answers 400 for limit=%s",
      async (limit) => {
        const { app, cookie, productId } = await withProduct();
        const res = await history(app, cookie, productId, `?limit=${limit}`);
        expect(res.status).toBe(400);
        expect(res.body).toEqual({ error: "bad_request" });
      },
    );

    it.each(["0", "-1", "1.5", "abc", "", "01", "1&before=2"])(
      "answers 400 for before=%s",
      async (before) => {
        const { app, cookie, productId } = await withProduct();
        const res = await history(app, cookie, productId, `?before=${before}`);
        expect(res.status).toBe(400);
        expect(res.body).toEqual({ error: "bad_request" });
      },
    );
  });

  it("answers 404 for an unknown product", async () => {
    const { app, cookie } = await withProduct();
    const res = await history(app, cookie, 999);
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "not_found" });
  });

  it.each(["abc", "0", "-1", "1.5", "01"])("answers 400 for the id %s", async (id) => {
    const { app, cookie } = await withProduct();
    const res = await history(app, cookie, id);
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "bad_request" });
  });

  it("answers 401 without a session", async () => {
    const { app, productId } = await withProduct();
    const res = await request(app).get(`/products/${productId}/movements`);
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: "unauthorized" });
  });

  it("works for a storekeeper too", async () => {
    const { app, cookie, productId } = await withProduct();
    await request(app).post("/workers").set("Cookie", cookie).send({ ...ANNA, role: "storekeeper" });
    const annaCookie = await login(app, ANNA);
    const res = await history(app, annaCookie, productId);
    expect(res.status).toBe(200);
  });

  it("keeps the stock equal to receipts minus write-offs read from the history", async () => {
    const { app, cookie, productId } = await withProduct();
    const series: ["receipts" | "writeoffs", number][] = [
      ["receipts", 10.5],
      ["writeoffs", 0.1],
      ["receipts", 0.2],
      ["writeoffs", 3.333],
      ["writeoffs", 100], // refused
      ["receipts", 1],
      ["writeoffs", 8.267],
    ];
    for (const [kind, quantity] of series) {
      await record(app, cookie, productId, kind, quantity);
    }
    const res = await history(app, cookie, productId, "?limit=200");
    const milli = (res.body.items as { type: string; quantity: number }[]).reduce(
      (acc, m) => acc + (m.type === "receipt" ? 1 : -1) * Math.round(m.quantity * 1000),
      0,
    );
    const list = await request(app).get("/products").set("Cookie", cookie);
    expect(res.body.items).toHaveLength(6);
    expect(list.body[0].stock).toBe(milli / 1000);
    expect(milli).toBe(10500 - 100 + 200 - 3333 + 1000 - 8267);
  });
});
