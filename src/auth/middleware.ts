import type { RequestHandler } from "express";
import type { Db } from "../db/client.js";
import type { WorkerView } from "../workers.js";
import { SESSION_COOKIE, readCookie } from "./cookies.js";
import { findSessionWorker } from "./sessions.js";

declare global {
  namespace Express {
    interface Request {
      /** The logged-in worker. Set by `authenticate` on every non-public request. */
      worker?: WorkerView;
    }
  }
}

/**
 * The only endpoints that need no session. To make an endpoint public,
 * add it here. Everything else, including unknown paths, needs a session.
 */
export const PUBLIC_ENDPOINTS: readonly { method: string; path: string }[] = [
  { method: "GET", path: "/health" },
  { method: "POST", path: "/auth/login" },
];

export function authenticate(db: Db, now: () => Date): RequestHandler {
  return (req, res, next) => {
    if (PUBLIC_ENDPOINTS.some((e) => e.method === req.method && e.path === req.path)) {
      next();
      return;
    }
    const token = readCookie(req.headers.cookie, SESSION_COOKIE);
    const worker = token ? findSessionWorker(db, token, now()) : undefined;
    if (!worker) {
      res.status(401).json({ error: "unauthorized" });
      return;
    }
    req.worker = worker;
    next();
  };
}
