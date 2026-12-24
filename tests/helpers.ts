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
