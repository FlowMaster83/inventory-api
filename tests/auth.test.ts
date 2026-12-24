import request from "supertest";
import { describe, expect, it } from "vitest";
import { sessions, workers } from "../src/db/schema.js";
import { ADMIN, login, setup } from "./helpers.js";

const UNAUTHORIZED = { error: "unauthorized" };

describe("GET /auth/me", () => {
  it("returns the worker for a valid session cookie", async () => {
    const { app } = await setup();
    const cookie = await login(app);
    const res = await request(app).get("/auth/me").set("Cookie", cookie);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id: expect.any(Number), username: "Admin", role: "admin" });
  });

  it("answers 401 without a cookie", async () => {
    const { app } = await setup();
    const res = await request(app).get("/auth/me");
    expect(res.status).toBe(401);
    expect(res.body).toEqual(UNAUTHORIZED);
  });

  it.each([
    ["a made-up token", "session=" + "A".repeat(43)],
    ["an empty token", "session="],
    ["another cookie name", "other=abc"],
    ["garbage", "%%%;;=="],
  ])("answers 401 for %s", async (_name, cookie) => {
    const { app } = await setup();
    const res = await request(app).get("/auth/me").set("Cookie", cookie);
    expect(res.status).toBe(401);
    expect(res.body).toEqual(UNAUTHORIZED);
  });

  it("finds the session cookie among other cookies", async () => {
    const { app } = await setup();
    const cookie = await login(app);
    const res = await request(app)
      .get("/auth/me")
      .set("Cookie", `a=1; ${cookie}; b=2`);
    expect(res.status).toBe(200);
  });
});

describe("default deny", () => {
  it("keeps GET /health and POST /auth/login public", async () => {
    const { app } = await setup();
    expect((await request(app).get("/health")).status).toBe(200);
    expect((await request(app).post("/auth/login").send(ADMIN)).status).toBe(200);
  });

  it("answers 401 for an unknown path without a session", async () => {
    const { app } = await setup();
    for (const path of ["/nope", "/health/", "/auth", "/workers"]) {
      const res = await request(app).get(path);
      expect(res.status, path).toBe(401);
      expect(res.body).toEqual(UNAUTHORIZED);
    }
  });

  it("does not make other methods of a public path public", async () => {
    const { app } = await setup();
    expect((await request(app).post("/health")).status).toBe(401);
    expect((await request(app).get("/auth/login")).status).toBe(401);
  });

  it("answers 404 for an unknown path with a valid session", async () => {
    const { app } = await setup();
    const cookie = await login(app);
    const res = await request(app).get("/nope").set("Cookie", cookie);
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "not_found" });
  });

  it("protects a new route without extra code", async () => {
    const { app } = await setup({
      mount: (a) => {
        a.get("/temporary", (_req, res) => {
          res.json({ ok: true });
        });
      },
    });
    const denied = await request(app).get("/temporary");
    expect(denied.status).toBe(401);
    expect(denied.body).toEqual(UNAUTHORIZED);

    const cookie = await login(app);
    const allowed = await request(app).get("/temporary").set("Cookie", cookie);
    expect(allowed.status).toBe(200);
    expect(allowed.body).toEqual({ ok: true });
  });
});

describe("session lifetime", () => {
  it("is valid just before 7 days and invalid at 7 days, and the row is removed", async () => {
    let now = new Date("2026-01-01T00:00:00Z");
    const { app, db } = await setup({ now: () => now });
    const cookie = await login(app);

    now = new Date("2026-01-07T23:59:59Z");
    expect((await request(app).get("/auth/me").set("Cookie", cookie)).status).toBe(200);

    now = new Date("2026-01-08T00:00:00Z");
    const res = await request(app).get("/auth/me").set("Cookie", cookie);
    expect(res.status).toBe(401);
    expect(res.body).toEqual(UNAUTHORIZED);
    expect(db.select().from(sessions).all()).toHaveLength(0);
  });

  it("is not renewed by use", async () => {
    let now = new Date("2026-01-01T00:00:00Z");
    const { app } = await setup({ now: () => now });
    const cookie = await login(app);

    now = new Date("2026-01-05T00:00:00Z");
    await request(app).get("/auth/me").set("Cookie", cookie);
    now = new Date("2026-01-09T00:00:00Z");
    expect((await request(app).get("/auth/me").set("Cookie", cookie)).status).toBe(401);
  });

  it("does not delete a session of another worker when one expires", async () => {
    let now = new Date("2026-01-01T00:00:00Z");
    const { app, db } = await setup({ now: () => now });
    const old = await login(app);
    now = new Date("2026-01-05T00:00:00Z");
    const fresh = await login(app);

    now = new Date("2026-01-09T00:00:00Z");
    expect((await request(app).get("/auth/me").set("Cookie", old)).status).toBe(401);
    expect((await request(app).get("/auth/me").set("Cookie", fresh)).status).toBe(200);
    expect(db.select().from(sessions).all()).toHaveLength(1);
  });
});

describe("deactivated worker", () => {
  it("has no valid session even though the row exists", async () => {
    const { app, db } = await setup();
    const cookie = await login(app);
    db.update(workers).set({ active: false }).run();
    const res = await request(app).get("/auth/me").set("Cookie", cookie);
    expect(res.status).toBe(401);
    expect(res.body).toEqual(UNAUTHORIZED);
  });
});
