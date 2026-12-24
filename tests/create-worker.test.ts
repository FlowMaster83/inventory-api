import request from "supertest";
import { describe, expect, it } from "vitest";
import { login, setup } from "./helpers.js";

const NEW_WORKER = {
  username: "Anna",
  password: "long-enough-password",
  role: "storekeeper",
};

describe("POST /workers", () => {
  it("lets an admin create a worker who can then log in", async () => {
    const { app } = await setup();
    const cookie = await login(app);

    const res = await request(app).post("/workers").set("Cookie", cookie).send(NEW_WORKER);
    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      id: expect.any(Number),
      username: "Anna",
      role: "storekeeper",
    });

    const loginRes = await request(app)
      .post("/auth/login")
      .send({ username: "Anna", password: NEW_WORKER.password });
    expect(loginRes.status).toBe(200);
  });

  it("does not show the password or its hash", async () => {
    const { app } = await setup();
    const cookie = await login(app);
    const res = await request(app).post("/workers").set("Cookie", cookie).send(NEW_WORKER);
    expect(Object.keys(res.body).sort()).toEqual(["id", "role", "username"]);
    expect(res.text).not.toContain("argon2");
    expect(res.text).not.toContain(NEW_WORKER.password);
  });

  it("answers 403 to a storekeeper", async () => {
    const { app } = await setup();
    const adminCookie = await login(app);
    await request(app).post("/workers").set("Cookie", adminCookie).send(NEW_WORKER);
    const cookie = await login(app, { username: "Anna", password: NEW_WORKER.password });

    const res = await request(app)
      .post("/workers")
      .set("Cookie", cookie)
      .send({ ...NEW_WORKER, username: "Boris" });
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: "forbidden" });
  });

  it("answers 401 without a session", async () => {
    const { app } = await setup();
    const res = await request(app).post("/workers").send(NEW_WORKER);
    expect(res.status).toBe(401);
  });

  it("answers 409 for a taken username in any letter case", async () => {
    const { app } = await setup();
    const cookie = await login(app);
    const res = await request(app)
      .post("/workers")
      .set("Cookie", cookie)
      .send({ ...NEW_WORKER, username: "aDMIN" });
    expect(res.status).toBe(409);
  });

  it.each([
    ["a short password", { ...NEW_WORKER, password: "123456789" }],
    ["an unknown role", { ...NEW_WORKER, role: "owner" }],
    ["a missing role", { username: "Anna", password: NEW_WORKER.password }],
    ["a non-string username", { ...NEW_WORKER, username: 5 }],
    ["an empty username", { ...NEW_WORKER, username: "  " }],
  ])("answers 400 for %s", async (_name, body) => {
    const { app } = await setup();
    const cookie = await login(app);
    const res = await request(app).post("/workers").set("Cookie", cookie).send(body);
    expect(res.status).toBe(400);
  });

  it("answers 400 for a body that is not JSON", async () => {
    const { app } = await setup();
    const cookie = await login(app);
    const res = await request(app)
      .post("/workers")
      .set("Cookie", cookie)
      .set("Content-Type", "application/json")
      .send("{bad");
    expect(res.status).toBe(400);
  });
});
