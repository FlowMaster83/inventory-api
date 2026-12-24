import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import type { Db } from "./client.js";

const migrationsFolder = resolve(import.meta.dirname, "../../drizzle");

/** Applies pending migrations. Does nothing while no migration exists yet. */
export function runMigrations(db: Db): void {
  if (!existsSync(join(migrationsFolder, "meta", "_journal.json"))) {
    return;
  }
  migrate(db, { migrationsFolder });
}
