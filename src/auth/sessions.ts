import { createHash, randomBytes } from "node:crypto";
import { and, eq, lte } from "drizzle-orm";
import type { Db } from "../db/client.js";
import { sessions, workers } from "../db/schema.js";
import type { WorkerView } from "../workers.js";

export const SESSION_LIFETIME_SECONDS = 7 * 24 * 60 * 60;

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Creates a session and returns the raw token. The raw token is not stored. */
export function createSession(db: Db, workerId: number, now: Date): string {
  const token = randomBytes(32).toString("base64url");
  db.insert(sessions)
    .values({
      workerId,
      tokenHash: hashToken(token),
      createdAt: now,
      expiresAt: new Date(now.getTime() + SESSION_LIFETIME_SECONDS * 1000),
    })
    .run();
  return token;
}

/** Deletes the one session that belongs to the raw token. */
export function deleteSessionByToken(db: Db, token: string): void {
  db.delete(sessions).where(eq(sessions.tokenHash, hashToken(token))).run();
}

/** Deletes the sessions of one worker that are expired at `now`. */
export function deleteExpiredSessions(db: Db, workerId: number, now: Date): void {
  db.delete(sessions)
    .where(and(eq(sessions.workerId, workerId), lte(sessions.expiresAt, now)))
    .run();
}

/**
 * Finds the worker of a valid session by the raw token.
 * An expired session is deleted here. A deactivated worker has no valid session.
 */
export function findSessionWorker(
  db: Db,
  token: string,
  now: Date,
): WorkerView | undefined {
  const row = db
    .select({
      sessionId: sessions.id,
      expiresAt: sessions.expiresAt,
      id: workers.id,
      username: workers.username,
      role: workers.role,
      active: workers.active,
    })
    .from(sessions)
    .innerJoin(workers, eq(sessions.workerId, workers.id))
    .where(eq(sessions.tokenHash, hashToken(token)))
    .get();
  if (!row) return undefined;
  if (row.expiresAt <= now) {
    db.delete(sessions).where(eq(sessions.id, row.sessionId)).run();
    return undefined;
  }
  if (!row.active) return undefined;
  return { id: row.id, username: row.username, role: row.role };
}
