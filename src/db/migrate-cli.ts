import { loadConfig } from "../config.js";
import { createDb } from "./client.js";
import { runMigrations } from "./migrate.js";

const db = createDb(loadConfig().databaseUrl);
runMigrations(db);
db.$client.close();
console.log("Migrations applied.");
