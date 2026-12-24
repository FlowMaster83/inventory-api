import request from "supertest";
import { describe, expect, it } from "vitest";
import { sessions } from "../src/db/schema.js";
import { login, setup } from "./helpers.js";

describe("POST /auth/logout", () => {
  it("answers 204 and the same cookie then gives 401 on /auth/me", async () => {
    const { app, db } = await setup();
    const cookie = await login(app);

    const res = await request(app).post("/auth/logout").set("Cookie", cookie);
    expect(res.status).toBe(204);
    expect(res.text).toBe("");

    const me = await request(app).get("/auth/me").set("Cookie", cookie);
    expect(me.status).toBe(401);
    expect(db.select().from(sessions).all()).toHaveLength(0);
  });

  it("clears the cookie in the answer", async () => {
    const { app } = await setup();
    const cookie = await login(app);

    const res = await request(app).post("/auth/logout").set("Cookie", cookie);
    const setCookie = res.headers["set-cookie"]?.[0] ?? "";
    expect(setCookie).toMatch(/^session=;/);
    expect(setCookie).toContain("Max-Age=0");
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("SameSite=Strict");
    expect(setCookie).toContain("Path=/");
  });

  it("ends only the current session of a worker with many sessions", async () => {
    const { app } = await setup();
    const first = await login(app);
    const second = await login(app);
    expect(second).not.toBe(first);

    expect((await request(app).post("/auth/logout").set("Cookie", first)).status).toBe(204);

    expect((await request(app).get("/auth/me").set("Cookie", first)).status).toBe(401);
    expect((await request(app).get("/auth/me").set("Cookie", second)).status).toBe(200);
  });

  it("answers 401 without a cookie", async () => {
    const { app } = await setup();
    const res = await request(app).post("/auth/logout");
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: "unauthorized" });
  });

  it("answers 401 on a second logout with the same cookie", async () => {
    const { app } = await setup();
    const cookie = await login(app);
    await request(app).post("/auth/logout").set("Cookie", cookie);
    const res = await request(app).post("/auth/logout").set("Cookie", cookie);
    expect(res.status).toBe(401);
  });

  it("adds Secure to the clearing cookie in production", async () => {
    const { app } = await setup({ secureCookies: true });
    const cookie = await login(app);
    const res = await request(app).post("/auth/logout").set("Cookie", cookie);
    expect(res.headers["set-cookie"]?.[0]).toContain("Secure");
  });
});
