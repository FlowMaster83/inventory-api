import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { createDb } from "./db/client.js";
import { runMigrations } from "./db/migrate.js";

const config = loadConfig();
const db = createDb(config.databaseUrl);
runMigrations(db);

createApp(db, { secureCookies: config.secureCookies }).listen(config.port, () => {
  console.log(`Listening on port ${config.port}`);
});
