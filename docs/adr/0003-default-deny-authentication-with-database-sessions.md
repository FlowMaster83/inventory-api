# 0003. Default-deny authentication with database sessions

Status: accepted

## Context

Only warehouse workers may use the API. New endpoints will be added feature by feature. A forgotten check on one endpoint must not expose data.

## Decision

- One global middleware runs before all routes. It requires a valid session on every request. The only exceptions are an explicit allowlist: `GET /health` and `POST /auth/login`. Unknown paths without a session get `401`, not `404`.
- A session is a database row. Login creates it. Logout and deactivation delete it. The session lives 7 days with no renewal.
- The session token is 32 random bytes. The database stores only its SHA-256 hash.
- The token travels in a cookie: `HttpOnly`, `SameSite=Strict`, `Path=/`, `Max-Age` 7 days, `Secure` in production. The `Cookie` header is read by a small own function, with no `cookie-parser` dependency.
- `SameSite=Strict` is the CSRF protection. There are no CSRF tokens.
- Login gives the same `401 {"error":"invalid_credentials"}` for an unknown username and a wrong password.
- Two fixed roles, `admin` and `storekeeper`, stored in a `role` column with a `CHECK` constraint.

## Consequences

- A new endpoint is protected without any extra code. Making it public is a visible change to the allowlist.
- Every authenticated request reads the database. This is fine at the expected load (ADR-0001).
- A leaked database file does not give valid tokens.
- Known limit: no lockout and no rate limit on login, so password guessing is not slowed down. Add this in a separate feature if needed.
- Known limit: no password change or reset, and no reactivation of a worker, in the first version.
- Cookie auth works for browsers and for HTTP clients that keep cookies. Clients that cannot keep cookies need a separate decision.
