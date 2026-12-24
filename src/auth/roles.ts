import type { RequestHandler } from "express";
import type { Role } from "../workers.js";

/**
 * Lets only workers with the given role through. Use it after `authenticate`.
 * A wrong role gives `403`.
 */
export function requireRole(role: Role): RequestHandler {
  return (req, res, next) => {
    if (req.worker?.role !== role) {
      res.status(403).json({ error: "forbidden" });
      return;
    }
    next();
  };
}
