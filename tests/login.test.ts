import request from "supertest";
import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { sessions, workers } from "../src/db/schema.js";
import { createWorker } from "../src/workers.js";
import { ADMIN, setup } from "./helpers.js";

describe("POST /auth/login", () => {
  it("logs in with the right password and sets the session cookie", async () => {
    const { app } = await setup();
    const res = await request(app).post("/auth/login").send(ADMIN);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      id: expect.any(Number),
      username: "Admin",
      role: "admin",
    });
    const cookie = res.headers["set-cookie"]?.[0] ?? "";
    expect(cookie).toMatch(/^session=[A-Za-z0-9_-]{43};/);
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Strict");
    expect(cookie).toContain("Path=/");
    expect(cookie).toContain("Max-Age=604800");
    expect(cookie).not.toContain("Secure");
  });

  it("adds Secure to the cookie in production mode", async () => {
    const { app } = await setup({ secureCookies: true });
    const res = await request(app).post("/auth/login").send(ADMIN);
    expect(res.headers["set-cookie"]?.[0]).toContain("; Secure");
  });

  it("matches the username ignoring letter case", async () => {
    const { app } = await setup();
    const res = await request(app)
      .post("/auth/login")
      .send({ username: "aDMIN", password: ADMIN.password });
    expect(res.status).toBe(200);
    expect(res.body.username).toBe("Admin");
  });

  it("gives the same 401 for a wrong password and an unknown username", async () => {
    const { app } = await setup();
    const wrongPassword = await request(app)
      .post("/auth/login")
      .send({ username: ADMIN.username, password: "wrong-password-1" });
    const unknownUser = await request(app)
      .post("/auth/login")
      .send({ username: "nobody", password: ADMIN.password });

    for (const res of [wrongPassword, unknownUser]) {
      expect(res.status).toBe(401);
      expect(res.body).toEqual({ error: "invalid_credentials" });
      expect(res.headers["set-cookie"]).toBeUndefined();
    }
  });

  it.each([
    ["no body", undefined],
    ["missing password", { username: "Admin" }],
    ["missing username", { password: "correct-horse-battery" }],
    ["non-string username", { username: 1, password: "correct-horse-battery" }],
    ["non-string password", { username: "Admin", password: ["x"] }],
  ])("answers 400 for a bad body: %s", async (_name, body) => {
    const { app } = await setup();
    const res = await request(app).post("/auth/login").send(body);
    expect(res.status).toBe(400);
  });

  it("answers 400 for malformed JSON", async () => {
    const { app } = await setup();
    const res = await request(app)
      .post("/auth/login")
      .set("Content-Type", "application/json")
      .send("{not json");
    expect(res.status).toBe(400);
  });

  it("gives 401 to a deactivated worker", async () => {
    const { app, db } = await setup();
    db.update(workers).set({ active: false }).run();
    const res = await request(app).post("/auth/login").send(ADMIN);
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: "invalid_credentials" });
    expect(res.headers["set-cookie"]).toBeUndefined();
  });
});

describe("sessions created by login", () => {
  it("stores a hash of the token and not the token", async () => {
    const { app, db } = await setup();
    const res = await request(app).post("/auth/login").send(ADMIN);
    const token = /^session=([^;]+)/.exec(res.headers["set-cookie"]![0]!)![1]!;

    const rows = db.select().from(sessions).all();
    expect(rows).toHaveLength(1);
    expect(rows[0]!.tokenHash).not.toBe(token);
    expect(rows[0]!.tokenHash).not.toContain(token);
  });

  it("lets one worker have many sessions with different tokens", async () => {
    const { app, db } = await setup();
    const first = await request(app).post("/auth/login").send(ADMIN);
    const second = await request(app).post("/auth/login").send(ADMIN);
    expect(first.headers["set-cookie"]![0]).not.toBe(
      second.headers["set-cookie"]![0],
    );
    expect(db.select().from(sessions).all()).toHaveLength(2);
  });

  it("expires 7 days after login", async () => {
    const start = new Date("2026-01-01T00:00:00Z");
    const { app, db } = await setup({ now: () => start });
    await request(app).post("/auth/login").send(ADMIN);
    const [row] = db.select().from(sessions).all();
    expect(row!.expiresAt).toEqual(new Date("2026-01-08T00:00:00Z"));
  });

  it("deletes the expired sessions of the worker at login, and only theirs", async () => {
    let now = new Date("2026-01-01T00:00:00Z");
    const { app, db } = await setup({ now: () => now });
    await createWorker(db, {
      username: "anna",
      password: "long-enough-password",
      role: "storekeeper",
    });
    const anna = { username: "anna", password: "long-enough-password" };
    await request(app).post("/auth/login").send(ADMIN);
    await request(app).post("/auth/login").send(anna);
    expect(db.select().from(sessions).all()).toHaveLength(2);

    now = new Date("2026-01-09T00:00:00Z"); // both sessions are expired
    await request(app).post("/auth/login").send(ADMIN);

    const rows = db.select().from(sessions).all();
    // The old admin session is gone. Anna's expired session stays.
    // The new admin session exists.
    expect(rows).toHaveLength(2);
    const adminId = db.select().from(workers).where(eq(workers.username, "Admin")).get()!.id;
    const adminRows = rows.filter((r) => r.workerId === adminId);
    expect(adminRows).toHaveLength(1);
    expect(adminRows[0]!.expiresAt.getTime()).toBeGreaterThan(now.getTime());
  });
});

describe("POST /auth/login with a Cyrillic username", () => {
  it("matches the username ignoring letter case", async () => {
    const { app, db } = await setup();
    await createWorker(db, {
      username: "Іван",
      password: "long-enough-password",
      role: "storekeeper",
    });
    const res = await request(app)
      .post("/auth/login")
      .send({ username: "іВАН", password: "long-enough-password" });
    expect(res.status).toBe(200);
    expect(res.body.username).toBe("Іван");
  });
});
