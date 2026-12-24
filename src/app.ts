import express, {
  type Express,
  type ErrorRequestHandler,
  type RequestHandler,
} from "express";
import type { Db } from "./db/client.js";
import { authenticate } from "./auth/middleware.js";
import { authRouter } from "./routes/auth.js";
import { healthRouter } from "./routes/health.js";
import { productsRouter } from "./routes/products.js";
import { workersRouter } from "./routes/workers.js";

const notFound: RequestHandler = (_req, res) => {
  res.status(404).json({ error: "not_found" });
};

const internalError: ErrorRequestHandler = (err, _req, res, _next) => {
  // Client errors from body parsing (malformed JSON, too large) are not 500.
  const status = err?.status ?? err?.statusCode;
  if (Number.isInteger(status) && status >= 400 && status < 500) {
    res.status(status).json({ error: "bad_request" });
    return;
  }
  console.error(err);
  res.status(500).json({ error: "internal" });
};

export interface AppOptions {
  /** Clock function. Tests use it to move time. Default is the system time. */
  now?: () => Date;
  /** Adds `Secure` to the session cookie. */
  secureCookies?: boolean;
  /** Adds routes after the authentication middleware. Tests use it. */
  mount?: (app: Express) => void;
}

export function createApp(db: Db, options: AppOptions = {}) {
  const now = options.now ?? (() => new Date());
  const app = express();
  app.use(authenticate(db, now));
  app.use(healthRouter(db));
  app.use(
    authRouter(db, {
      now,
      secureCookies: options.secureCookies ?? false,
    }),
  );
  app.use(workersRouter(db, { now }));
  app.use(productsRouter(db, { now }));
  options.mount?.(app);
  app.use(notFound);
  app.use(internalError);
  return app;
}
