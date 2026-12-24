import request from "supertest";
import { createApp } from "../src/app.js";
import { createDb } from "../src/db/client.js";
import { runMigrations } from "../src/db/migrate.js";
import { createWorker } from "../src/workers.js";

export const ADMIN = {
  username: "Admin",
  password: "correct-horse-battery",
} as const;

/** In-memory database with the schema applied and the first admin created. */
export async function setup(options: Parameters<typeof createApp>[1] = {}) {
  const db = createDb(":memory:");
  runMigrations(db);
  await createWorker(db, { ...ADMIN, role: "admin" });
  return { db, app: createApp(db, options) };
}

/** Logs in and returns the value for the `Cookie` request header. */
export async function login(
  app: Parameters<typeof request>[0],
  credentials: { username: string; password: string } = ADMIN,
): Promise<string> {
  const res = await request(app).post("/auth/login").send(credentials);
  const setCookie = res.headers["set-cookie"]?.[0];
  if (res.status !== 200 || !setCookie) {
    throw new Error(`Login failed in test setup: ${res.status}`);
  }
  return setCookie.split(";")[0]!;
}
