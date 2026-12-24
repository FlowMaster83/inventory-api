import { createHash, randomBytes } from "node:crypto";
import { and, eq, lte } from "drizzle-orm";
import type { Db } from "../db/client.js";
import { sessions } from "../db/schema.js";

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

/** Deletes the sessions of one worker that are expired at `now`. */
export function deleteExpiredSessions(db: Db, workerId: number, now: Date): void {
  db.delete(sessions)
    .where(and(eq(sessions.workerId, workerId), lte(sessions.expiresAt, now)))
    .run();
}
