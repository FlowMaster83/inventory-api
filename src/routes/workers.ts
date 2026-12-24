import express, { Router } from "express";
import type { Db } from "../db/client.js";
import { requireRole } from "../auth/roles.js";
import {
  ROLES,
  WorkerError,
  createWorker,
  deactivateWorker,
  type Role,
} from "../workers.js";

export interface WorkersOptions {
  now: () => Date;
}

export function workersRouter(db: Db, options: WorkersOptions): Router {
  const router = Router();

  router.post("/workers", requireRole("admin"), express.json(), async (req, res) => {
    const { username, password, role } = req.body ?? {};
    if (
      typeof username !== "string" ||
      typeof password !== "string" ||
      typeof role !== "string" ||
      !ROLES.includes(role as Role)
    ) {
      res.status(400).json({ error: "bad_request" });
      return;
    }
    try {
      const worker = await createWorker(
        db,
        { username, password, role: role as Role },
        options.now,
      );
      res.status(201).json(worker);
    } catch (err) {
      if (err instanceof WorkerError) {
        if (err.code === "username_taken") {
          res.status(409).json({ error: "username_taken" });
          return;
        }
        res.status(400).json({ error: "bad_request", message: err.message });
        return;
      }
      throw err;
    }
  });

  router.post("/workers/:id/deactivate", requireRole("admin"), (req, res) => {
    const id = req.params.id;
    if (typeof id === "string" && req.worker?.id === Number(id)) {
      res.status(409).json({ error: "cannot_deactivate_self" });
      return;
    }
    if (typeof id !== "string" || !/^\d+$/.test(id) || !deactivateWorker(db, Number(id))) {
      res.status(404).json({ error: "not_found" });
      return;
    }
    res.status(204).end();
  });

  return router;
}
