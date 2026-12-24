import express, { Router } from "express";
import type { Db } from "../db/client.js";
import { verifyAgainstDummy, verifyPassword } from "../auth/password.js";
import {
  SESSION_COOKIE,
  clearedSessionCookie,
  readCookie,
  sessionCookie,
} from "../auth/cookies.js";
import {
  createSession,
  deleteExpiredSessions,
  deleteSessionByToken,
} from "../auth/sessions.js";
import { findWorkerByUsername } from "../workers.js";

export interface AuthOptions {
  now: () => Date;
  secureCookies: boolean;
}

export function authRouter(db: Db, options: AuthOptions): Router {
  const router = Router();

  router.post("/auth/login", express.json(), async (req, res) => {
    const { username, password } = req.body ?? {};
    if (typeof username !== "string" || typeof password !== "string") {
      res.status(400).json({ error: "bad_request" });
      return;
    }
    const worker = findWorkerByUsername(db, username);
    if (!worker) {
      await verifyAgainstDummy(password);
    }
    if (
      !worker ||
      !(await verifyPassword(worker.passwordHash, password)) ||
      !worker.active
    ) {
      res.status(401).json({ error: "invalid_credentials" });
      return;
    }
    const now = options.now();
    deleteExpiredSessions(db, worker.id, now);
    const token = createSession(db, worker.id, now);
    res.setHeader("Set-Cookie", sessionCookie(token, options.secureCookies));
    res.status(200).json({
      id: worker.id,
      username: worker.username,
      role: worker.role,
    });
  });

  router.post("/auth/logout", (req, res) => {
    // `authenticate` has already checked that the cookie holds a valid session.
    const token = readCookie(req.headers.cookie, SESSION_COOKIE);
    if (token) deleteSessionByToken(db, token);
    res.setHeader("Set-Cookie", clearedSessionCookie(options.secureCookies));
    res.status(204).end();
  });

  router.get("/auth/me", (req, res) => {
    // `authenticate` has already rejected requests without a session.
    res.status(200).json(req.worker);
  });

  return router;
}
