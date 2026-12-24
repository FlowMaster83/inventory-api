import { parseArgs } from "node:util";
import { loadConfig } from "../config.js";
import { createDb } from "../db/client.js";
import { ROLES, WorkerError, createWorker, type Role } from "../workers.js";

const HELP = `Creates a worker. Use it to create the first admin.

Usage:
  npm run worker:create -- --username <name> --role <admin|storekeeper>

The password is never an argument, because the shell history would keep it.
The command asks for it in the terminal. Nothing is shown while you type.
It needs an interactive terminal.

The database is the one in DATABASE_URL (default ./data/inventory.db).
Apply the migrations first: npm run db:migrate
`;

/** Reads one line from the terminal without echo. */
function promptHidden(question: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const stdin = process.stdin;
    if (!stdin.isTTY) {
      reject(new Error("The password prompt needs an interactive terminal."));
      return;
    }
    process.stdout.write(question);
    stdin.setRawMode(true);
    stdin.setEncoding("utf8");
    stdin.resume();
    let value = "";
    const finish = () => {
      stdin.removeListener("data", onData);
      stdin.setRawMode(false);
      stdin.pause();
      process.stdout.write("\n");
    };
    const onData = (chunk: string) => {
      for (const ch of chunk) {
        if (ch === "\r" || ch === "\n") {
          finish();
          resolve(value);
          return;
        }
        if (ch === "\u0003") {
          finish();
          reject(new Error("Cancelled."));
          return;
        }
        if (ch === "\u007f" || ch === "\b") {
          value = value.slice(0, -1);
        } else {
          value += ch;
        }
      }
    };
    stdin.on("data", onData);
  });
}

async function main(): Promise<number> {
  const { values } = parseArgs({
    options: {
      username: { type: "string" },
      role: { type: "string" },
      help: { type: "boolean", short: "h" },
    },
  });

  if (values.help) {
    console.log(HELP);
    return 0;
  }
  if (!values.username || !values.role) {
    console.error("Both --username and --role are required.\n");
    console.error(HELP);
    return 2;
  }
  if (!(ROLES as readonly string[]).includes(values.role)) {
    console.error(`Role must be one of: ${ROLES.join(", ")}.`);
    return 2;
  }

  const password = await promptHidden("Password: ");
  const again = await promptHidden("Repeat password: ");
  if (password !== again) {
    console.error("The passwords are different.");
    return 1;
  }

  const db = createDb(loadConfig().databaseUrl);
  try {
    const worker = await createWorker(db, {
      username: values.username,
      password,
      role: values.role as Role,
    });
    console.log(`Created ${worker.role} "${worker.username}" (id ${worker.id}).`);
    return 0;
  } catch (err) {
    if (err instanceof WorkerError) {
      console.error(err.message);
      return 1;
    }
    if (err instanceof Error && /no such table/.test(err.message)) {
      console.error("The database has no tables. Run: npm run db:migrate");
      return 1;
    }
    throw err;
  } finally {
    db.$client.close();
  }
}

process.exitCode = await main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  return 1;
});
