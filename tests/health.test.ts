import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { createDb } from "../src/db/client.js";

describe("GET /health", () => {
  it("returns 200 when the database works", async () => {
    const db = createDb(":memory:");
    const res = await request(createApp(db)).get("/health");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ok" });
  });

  it("returns 503 when the database is closed", async () => {
    const db = createDb(":memory:");
    db.$client.close();
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await request(createApp(db)).get("/health");
    spy.mockRestore();
    expect(res.status).toBe(503);
    expect(res.body).toEqual({ status: "error" });
  });
});

describe("error handling", () => {
  it("returns 404 JSON for an unknown route", async () => {
    const res = await request(createApp(createDb(":memory:"))).get("/nope");
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "not_found" });
  });
});
