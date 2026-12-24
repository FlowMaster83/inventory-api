import { eq } from "drizzle-orm";
import type { Db } from "./db/client.js";
import { sessions, workers } from "./db/schema.js";
import { MIN_PASSWORD_LENGTH, hashPassword } from "./auth/password.js";

export const ROLES = ["admin", "storekeeper"] as const;
export type Role = (typeof ROLES)[number];

export interface WorkerView {
  id: number;
  username: string;
  role: Role;
}

export interface NewWorker {
  username: string;
  password: string;
  role: Role;
}

export type WorkerErrorCode =
  | "invalid_username"
  | "password_too_short"
  | "invalid_role"
  | "username_taken";

/** A rule of worker creation was broken. `message` is safe to show to the user. */
export class WorkerError extends Error {
  constructor(
    readonly code: WorkerErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "WorkerError";
  }
}

/** Creates a worker. Used by the command line and by the HTTP routes. */
export async function createWorker(
  db: Db,
  input: NewWorker,
  now: () => Date = () => new Date(),
): Promise<WorkerView> {
  if (input.username.trim() === "") {
    throw new WorkerError("invalid_username", "Username must not be empty.");
  }
  if (input.password.length < MIN_PASSWORD_LENGTH) {
    throw new WorkerError(
      "password_too_short",
      `Password must have at least ${MIN_PASSWORD_LENGTH} characters.`,
    );
  }
  if (!ROLES.includes(input.role)) {
    throw new WorkerError("invalid_role", `Role must be one of: ${ROLES.join(", ")}.`);
  }
  if (findWorkerByUsername(db, input.username)) {
    throw usernameTaken();
  }

  const passwordHash = await hashPassword(input.password);
  try {
    const [row] = db
      .insert(workers)
      .values({
        username: input.username,
        usernameLower: input.username.toLowerCase(),
        passwordHash,
        role: input.role,
        createdAt: now(),
      })
      .returning({ id: workers.id, username: workers.username, role: workers.role })
      .all();
    return row!;
  } catch (err) {
    // Another request took the username between the check and the insert.
    if ((err as { code?: string }).code === "SQLITE_CONSTRAINT_UNIQUE") {
      throw usernameTaken();
    }
    throw err;
  }
}

function usernameTaken(): WorkerError {
  return new WorkerError("username_taken", "This username is already taken.");
}

/**
 * Sets a worker inactive and deletes all their sessions.
 * Returns false when the id is unknown. Deactivating twice is not an error.
 * The worker row stays in the database. There is no undo.
 */
export function deactivateWorker(db: Db, id: number): boolean {
  return db.transaction((tx) => {
    const [row] = tx
      .update(workers)
      .set({ active: false })
      .where(eq(workers.id, id))
      .returning({ id: workers.id })
      .all();
    if (!row) return false;
    tx.delete(sessions).where(eq(sessions.workerId, id)).run();
    return true;
  });
}

export function findWorkerByUsername(db: Db, username: string) {
  return db
    .select()
    .from(workers)
    .where(eq(workers.usernameLower, username.toLowerCase()))
    .get();
}
