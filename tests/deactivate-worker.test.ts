import request from "supertest";
import { describe, expect, it } from "vitest";
import { sessions, workers } from "../src/db/schema.js";
import { login, setup } from "./helpers.js";

const ANNA = { username: "Anna", password: "long-enough-password" };

async function setupWithAnna() {
  const ctx = await setup();
  const adminCookie = await login(ctx.app);
  const created = await request(ctx.app)
    .post("/workers")
    .set("Cookie", adminCookie)
    .send({ ...ANNA, role: "storekeeper" });
  return { ...ctx, adminCookie, annaId: created.body.id as number };
}

describe("POST /workers/:id/deactivate", () => {
  it("answers 204 and ends the sessions of that worker at once", async () => {
    const { app, adminCookie, annaId } = await setupWithAnna();
    const annaCookie = await login(app, ANNA);
    expect((await request(app).get("/auth/me").set("Cookie", annaCookie)).status).toBe(200);

    const res = await request(app)
      .post(`/workers/${annaId}/deactivate`)
      .set("Cookie", adminCookie);
    expect(res.status).toBe(204);

    expect((await request(app).get("/auth/me").set("Cookie", annaCookie)).status).toBe(401);
  });

  it("refuses login of the deactivated worker", async () => {
    const { app, adminCookie, annaId } = await setupWithAnna();
    await request(app).post(`/workers/${annaId}/deactivate`).set("Cookie", adminCookie);

    const res = await request(app).post("/auth/login").send(ANNA);
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: "invalid_credentials" });
  });

  it("keeps the worker in the database", async () => {
    const { app, db, adminCookie, annaId } = await setupWithAnna();
    await request(app).post(`/workers/${annaId}/deactivate`).set("Cookie", adminCookie);

    const rows = db.select().from(workers).all();
    expect(rows.find((w) => w.id === annaId)?.active).toBe(false);
  });

  it("keeps the sessions of other workers valid", async () => {
    const { app, db, adminCookie, annaId } = await setupWithAnna();
    await login(app, ANNA);

    await request(app).post(`/workers/${annaId}/deactivate`).set("Cookie", adminCookie);

    expect((await request(app).get("/auth/me").set("Cookie", adminCookie)).status).toBe(200);
    expect(db.select().from(sessions).all().every((s) => s.workerId !== annaId)).toBe(true);
  });

  it("answers 404 for an unknown id", async () => {
    const { app, adminCookie } = await setupWithAnna();
    const res = await request(app).post("/workers/9999/deactivate").set("Cookie", adminCookie);
    expect(res.status).toBe(404);
  });

  it("answers 404 for an id that is not a number", async () => {
    const { app, adminCookie } = await setupWithAnna();
    const res = await request(app).post("/workers/abc/deactivate").set("Cookie", adminCookie);
    expect(res.status).toBe(404);
  });

  it("answers 204 on a second call for the same worker", async () => {
    const { app, adminCookie, annaId } = await setupWithAnna();
    const url = `/workers/${annaId}/deactivate`;
    expect((await request(app).post(url).set("Cookie", adminCookie)).status).toBe(204);
    expect((await request(app).post(url).set("Cookie", adminCookie)).status).toBe(204);
  });

  it("refuses an admin who deactivates themselves and keeps their session", async () => {
    const { app, db, adminCookie } = await setupWithAnna();
    const me = await request(app).get("/auth/me").set("Cookie", adminCookie);

    const res = await request(app)
      .post(`/workers/${me.body.id}/deactivate`)
      .set("Cookie", adminCookie);
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: "cannot_deactivate_self" });

    expect((await request(app).get("/auth/me").set("Cookie", adminCookie)).status).toBe(200);
    expect(db.select().from(workers).all().find((w) => w.id === me.body.id)?.active).toBe(true);
  });

  it("answers 403 to a storekeeper", async () => {
    const { app, annaId } = await setupWithAnna();
    const annaCookie = await login(app, ANNA);
    const res = await request(app)
      .post(`/workers/${annaId}/deactivate`)
      .set("Cookie", annaCookie);
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: "forbidden" });
  });

  it("answers 401 without a session", async () => {
    const { app, annaId } = await setupWithAnna();
    const res = await request(app).post(`/workers/${annaId}/deactivate`);
    expect(res.status).toBe(401);
  });
});
