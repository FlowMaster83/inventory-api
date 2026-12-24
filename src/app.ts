import express, {
  type ErrorRequestHandler,
  type RequestHandler,
} from "express";
import type { Db } from "./db/client.js";
import { healthRouter } from "./routes/health.js";

const notFound: RequestHandler = (_req, res) => {
  res.status(404).json({ error: "not_found" });
};

const internalError: ErrorRequestHandler = (err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: "internal" });
};

export function createApp(db: Db) {
  const app = express();
  app.use(healthRouter(db));
  app.use(notFound);
  app.use(internalError);
  return app;
}
