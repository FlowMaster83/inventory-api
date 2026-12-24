import request from "supertest";
import { describe, expect, it } from "vitest";
import { products } from "../src/db/schema.js";
import { login, setup } from "./helpers.js";

const MILK = { name: "Milk", sku: "MLK-1", unit: "l" };

describe("POST /products and GET /products", () => {
  it("creates a product with stock 0 and shows it in the list", async () => {
    const { app } = await setup();
    const cookie = await login(app);

    const created = await request(app).post("/products").set("Cookie", cookie).send(MILK);
    expect(created.status).toBe(201);
    expect(created.body).toEqual({ id: expect.any(Number), ...MILK, stock: 0 });

    const list = await request(app).get("/products").set("Cookie", cookie);
    expect(list.status).toBe(200);
    expect(list.body).toEqual([created.body]);
  });

  it("trims name and unit", async () => {
    const { app } = await setup();
    const cookie = await login(app);
    const res = await request(app)
      .post("/products")
      .set("Cookie", cookie)
      .send({ name: "  Milk  ", sku: "MLK-1", unit: " l " });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ name: "Milk", unit: "l" });
  });

  it.each([
    ["a stock key", { ...MILK, stock: 5 }],
    ["an unknown key", { ...MILK, color: "white" }],
    ["an empty name", { ...MILK, name: "   " }],
    ["a name over 120 characters", { ...MILK, name: "n".repeat(121) }],
    ["an empty sku", { ...MILK, sku: "" }],
    ["a sku over 40 characters", { ...MILK, sku: "s".repeat(41) }],
    ["a sku with a space inside", { ...MILK, sku: "MLK 1" }],
    ["a sku with a tab inside", { ...MILK, sku: "MLK\t1" }],
    ["an empty unit", { ...MILK, unit: " " }],
    ["a unit over 16 characters", { ...MILK, unit: "u".repeat(17) }],
    ["a missing name", { sku: "MLK-1", unit: "l" }],
    ["a name that is not a string", { ...MILK, name: 5 }],
    ["an array body", [MILK]],
  ])("answers 400 for %s", async (_label, body) => {
    const { app } = await setup();
    const cookie = await login(app);
    const res = await request(app).post("/products").set("Cookie", cookie).send(body);
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "bad_request" });

    const list = await request(app).get("/products").set("Cookie", cookie);
    expect(list.body).toEqual([]);
  });

  it("accepts the maximum lengths", async () => {
    const { app } = await setup();
    const cookie = await login(app);
    const res = await request(app)
      .post("/products")
      .set("Cookie", cookie)
      .send({ name: "n".repeat(120), sku: "s".repeat(40), unit: "u".repeat(16) });
    expect(res.status).toBe(201);
  });
});

describe("SKU uniqueness", () => {
  it.each([
    ["the same letter case", "MLK-1"],
    ["another letter case", "mlk-1"],
  ])("answers 409 sku_taken for %s", async (_label, sku) => {
    const { app } = await setup();
    const cookie = await login(app);
    await request(app).post("/products").set("Cookie", cookie).send(MILK);

    const res = await request(app)
      .post("/products")
      .set("Cookie", cookie)
      .send({ name: "Other", sku, unit: "pcs" });
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: "sku_taken" });

    const list = await request(app).get("/products").set("Cookie", cookie);
    expect(list.body).toHaveLength(1);
  });

  it("treats non-ASCII letters of another case as the same SKU", async () => {
    const { app } = await setup();
    const cookie = await login(app);
    await request(app)
      .post("/products")
      .set("Cookie", cookie)
      .send({ name: "Яблуко", sku: "АБ-1", unit: "кг" });

    const res = await request(app)
      .post("/products")
      .set("Cookie", cookie)
      .send({ name: "Груша", sku: "аб-1", unit: "кг" });
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: "sku_taken" });
  });
});

describe("GET /products order", () => {
  it("sorts by name without regard to case, then by id", async () => {
    const { app } = await setup();
    const cookie = await login(app);
    const names = ["banana", "Apple", "Яблуко", "apple", "Cherry", "апельсин"];
    for (const [i, name] of names.entries()) {
      const res = await request(app)
        .post("/products")
        .set("Cookie", cookie)
        .send({ name, sku: `sku-${i}`, unit: "pcs" });
      expect(res.status).toBe(201);
    }

    const list = await request(app).get("/products").set("Cookie", cookie);
    expect(list.body.map((p: { name: string }) => p.name)).toEqual([
      "Apple",
      "apple",
      "banana",
      "Cherry",
      "апельсин",
      "Яблуко",
    ]);
  });
});

describe("access to products", () => {
  it("answers 401 without a session", async () => {
    const { app } = await setup();
    const post = await request(app).post("/products").send(MILK);
    expect(post.status).toBe(401);
    expect(post.body).toEqual({ error: "unauthorized" });
    const get = await request(app).get("/products");
    expect(get.status).toBe(401);
    expect(get.body).toEqual({ error: "unauthorized" });
  });

  it("lets a storekeeper create and list products", async () => {
    const { app } = await setup();
    const adminCookie = await login(app);
    const password = "long-enough-password";
    await request(app)
      .post("/workers")
      .set("Cookie", adminCookie)
      .send({ username: "Anna", password, role: "storekeeper" });
    const cookie = await login(app, { username: "Anna", password });

    const created = await request(app).post("/products").set("Cookie", cookie).send(MILK);
    expect(created.status).toBe(201);
    const list = await request(app).get("/products").set("Cookie", cookie);
    expect(list.status).toBe(200);
    expect(list.body).toEqual([created.body]);
  });

  it("lets an admin create and list products", async () => {
    const { app } = await setup();
    const cookie = await login(app);
    const created = await request(app).post("/products").set("Cookie", cookie).send(MILK);
    expect(created.status).toBe(201);
    const list = await request(app).get("/products").set("Cookie", cookie);
    expect(list.status).toBe(200);
  });
});

describe("products table in the database", () => {
  const row = (over: Partial<typeof products.$inferInsert> = {}) => ({
    name: "Milk",
    sku: "MLK-1",
    skuLower: "mlk-1",
    unit: "l",
    createdAt: new Date(),
    ...over,
  });

  it("refuses a negative stock", async () => {
    const { db } = await setup();
    expect(() => db.insert(products).values(row({ stockMilli: -1 })).run()).toThrow(/CHECK/);
  });

  it("refuses a duplicate lower-case SKU", async () => {
    const { db } = await setup();
    db.insert(products).values(row()).run();
    expect(() =>
      db.insert(products).values(row({ sku: "MLK-1", name: "Other" })).run(),
    ).toThrow(/UNIQUE/);
  });
});

describe("PATCH /products/:id", () => {
  async function createMilk(app: Parameters<typeof request>[0], cookie: string) {
    const res = await request(app).post("/products").set("Cookie", cookie).send(MILK);
    return res.body as { id: number; name: string; sku: string; unit: string; stock: number };
  }

  it("renames a product and keeps sku, unit and stock", async () => {
    const { app } = await setup();
    const cookie = await login(app);
    const milk = await createMilk(app, cookie);

    const res = await request(app)
      .patch(`/products/${milk.id}`)
      .set("Cookie", cookie)
      .send({ name: "Oat milk" });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ...milk, name: "Oat milk" });

    const list = await request(app).get("/products").set("Cookie", cookie);
    expect(list.body).toEqual([{ ...milk, name: "Oat milk" }]);
  });

  it("trims the name and accepts 120 characters", async () => {
    const { app } = await setup();
    const cookie = await login(app);
    const milk = await createMilk(app, cookie);

    const trimmed = await request(app)
      .patch(`/products/${milk.id}`)
      .set("Cookie", cookie)
      .send({ name: "  Kefir  " });
    expect(trimmed.status).toBe(200);
    expect(trimmed.body.name).toBe("Kefir");

    const long = await request(app)
      .patch(`/products/${milk.id}`)
      .set("Cookie", cookie)
      .send({ name: "n".repeat(120) });
    expect(long.status).toBe(200);
  });

  it.each([
    ["a sku key", { name: "New", sku: "NEW-1" }],
    ["a unit key", { name: "New", unit: "kg" }],
    ["a stock key", { name: "New", stock: 5 }],
    ["an unknown key", { name: "New", color: "white" }],
    ["only a sku key", { sku: "NEW-1" }],
    ["an empty body", {}],
    ["an empty name", { name: "   " }],
    ["a name over 120 characters", { name: "n".repeat(121) }],
    ["a name that is not a string", { name: 5 }],
    ["an array body", [{ name: "New" }]],
  ])("answers 400 for %s and changes nothing", async (_label, body) => {
    const { app } = await setup();
    const cookie = await login(app);
    const milk = await createMilk(app, cookie);

    const res = await request(app).patch(`/products/${milk.id}`).set("Cookie", cookie).send(body);
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "bad_request" });

    const list = await request(app).get("/products").set("Cookie", cookie);
    expect(list.body).toEqual([milk]);
  });

  it.each(["abc", "0", "-1", "1.5", "01", "99999999999999999999"])(
    "answers 400 for the invalid id %s and changes nothing",
    async (id) => {
      const { app } = await setup();
      const cookie = await login(app);
      const milk = await createMilk(app, cookie);
      const res = await request(app)
        .patch(`/products/${id}`)
        .set("Cookie", cookie)
        .send({ name: "New" });
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ error: "bad_request" });
      const list = await request(app).get("/products").set("Cookie", cookie);
      expect(list.body).toEqual([milk]);
    },
  );

  it("answers 400 for a malformed JSON body", async () => {
    const { app } = await setup();
    const cookie = await login(app);
    const milk = await createMilk(app, cookie);
    const res = await request(app)
      .patch(`/products/${milk.id}`)
      .set("Cookie", cookie)
      .set("Content-Type", "application/json")
      .send("{bad");
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "bad_request" });
  });

  it("answers 404 for an unknown product", async () => {
    const { app } = await setup();
    const cookie = await login(app);
    const res = await request(app).patch("/products/999").set("Cookie", cookie).send({ name: "New" });
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "not_found" });
  });

  it("answers 401 without a session", async () => {
    const { app } = await setup();
    const res = await request(app).patch("/products/1").send({ name: "New" });
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: "unauthorized" });
  });

  it("lets a storekeeper rename a product", async () => {
    const { app } = await setup();
    const adminCookie = await login(app);
    const milk = await createMilk(app, adminCookie);
    const password = "long-enough-password";
    await request(app)
      .post("/workers")
      .set("Cookie", adminCookie)
      .send({ username: "Anna", password, role: "storekeeper" });
    const cookie = await login(app, { username: "Anna", password });

    const res = await request(app)
      .patch(`/products/${milk.id}`)
      .set("Cookie", cookie)
      .send({ name: "Oat milk" });
    expect(res.status).toBe(200);
    expect(res.body.name).toBe("Oat milk");
  });
});
