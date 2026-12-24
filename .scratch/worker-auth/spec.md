# Worker authentication

Status: ready-for-agent

Terms follow `GLOSSARY.md` (Worker, Role, Deactivated worker, Session, Session token, Public endpoint). Decisions follow ADR-0002 (argon2) and ADR-0003 (default-deny authentication with database sessions).

## Problem Statement

The API has no authentication. Anyone who can reach the server could use the warehouse endpoints once they exist. The shop needs to know which worker does each action. A worker who leaves the shop must lose access at once. A new endpoint added later must not be open by mistake.

## Solution

Workers log in with a username and a password. The server starts a session and sends the session token in a cookie. Every endpoint needs a valid session, except `GET /health` and `POST /auth/login`. Without authentication only `GET /health`, login and registration are available. Registration does not exist in this version, so only `GET /health` and login are public. There are two roles. An `admin` creates and deactivates workers. A `storekeeper` uses the warehouse endpoints. There is no public registration. The first admin is created from the command line.

## User Stories

1. As a storekeeper, I want to log in with my username and password, so that I can use the warehouse endpoints.
2. As a storekeeper, I want my username to be case-insensitive, so that a capital letter by mistake does not lock me out.
3. As a storekeeper, I want a clear `401` answer when my username or password is wrong, so that I know to try again.
4. As a storekeeper, I want the same answer for a wrong username and a wrong password, so that nobody can find out which usernames exist.
5. As a storekeeper, I want my session to last 7 days, so that I do not log in many times in a week.
6. As a storekeeper, I want to log in on my phone and on a PC at the same time, so that I can work on both.
7. As a storekeeper, I want to log out, so that nobody else can use my session on a shared device.
8. As a storekeeper, I want logout to end only the session I am using, so that my other devices stay logged in.
9. As a storekeeper, I want to ask who I am logged in as (`GET /auth/me`), so that a client can show my name and role.
10. As a storekeeper, I want a `401` when my session has expired, so that I know to log in again.
11. As a storekeeper, I want my password to be stored as a hash, so that a leaked database does not show it.
12. As an admin, I want to create a worker with a username, a password and a role, so that a new person can use the API.
13. As an admin, I want a clear error when the username is already taken (in any letter case), so that I choose another one.
14. As an admin, I want a clear error when the password is shorter than 10 characters, so that weak passwords are refused.
15. As an admin, I want a clear error when the role is not `admin` or `storekeeper`, so that no worker has an unknown role.
16. As an admin, I want to deactivate a worker who left the shop, so that they cannot use the API any more.
17. As an admin, I want deactivation to end all sessions of that worker at once, so that they lose access now and not after 7 days.
18. As an admin, I want a deactivated worker to be refused at login, so that they cannot start a new session.
19. As an admin, I want deactivated workers to stay in the database, so that stock movements can still refer to them.
20. As an admin, I want to create another admin, so that the shop does not depend on one person.
21. As a storekeeper, I want a `403` when I call an admin endpoint, so that I know I do not have the right.
22. As the shop owner, I want to create the first admin from the command line, so that I can start without any open registration.
23. As the shop owner, I want the command to refuse a short password or a taken username, so that the first admin follows the same rules as all others.
24. As the shop owner, I want no public registration endpoint, so that strangers cannot create accounts.
25. As a developer, I want every route to need a session by default, so that a new endpoint is protected without extra code.
26. As a developer, I want to make an endpoint public only by adding it to one visible allowlist, so that an open endpoint is always a deliberate choice.
27. As a developer, I want unknown paths without a session to give `401`, so that the API does not show which paths exist.
28. As an operator, I want `GET /health` to stay open, so that monitoring works without a login.
29. As an operator, I want the session cookie to be `Secure` in production, so that it is not sent over plain HTTP.
30. As an operator, I want the cookie to be `HttpOnly` and `SameSite=Strict`, so that scripts cannot read it and other sites cannot use it.
31. As an operator, I want a logged-out or expired token to stop working, so that a stolen old cookie is useless.
32. As an operator, I want the database to hold only a hash of each token, so that a leaked database file gives no valid tokens.
33. As a storekeeper, I want an expired session to be removed when I use it, so that old rows do not pile up.
34. As a storekeeper, I want my own expired sessions to be removed at login, so that the sessions table stays small.

## Implementation Decisions

**Data model (schema change, new migration)**

- `workers` table: id, unique username (case-insensitive), password hash, role, active flag, created time. The `role` column is text with a `CHECK` for `admin` and `storekeeper`. A worker is never deleted.
- `sessions` table: id, worker reference, SHA-256 hash of the token (unique), created time, expiry time. Deleting a session row ends the session. Sessions of a worker are removed when the worker is deactivated.

**Dependency**

- Add `argon2` for password hashing (ADR-0002). Check the installed version against the Node version in `package.json` and `.nvmrc` before install. Check that a prebuilt binary exists for the development platform.

**Modules**

- Password module: hash a password and verify a password against a hash. It enforces the minimum length of 10 characters on creation.
- Worker module: create a worker, find a worker by username, deactivate a worker. Used by both the HTTP routes and the command-line command.
- Session module: create a session for a worker (returns the raw token once), find a valid session by raw token, delete one session, delete all sessions of a worker, delete the expired sessions of a worker. It takes a clock function so that tests can control time.
- Cookie helper: read the session token from the `Cookie` header with a small own function (no `cookie-parser`). Build the `Set-Cookie` value with `HttpOnly`, `SameSite=Strict`, `Path=/`, `Max-Age` of 7 days, and `Secure` when `NODE_ENV=production`. A logout answer clears the cookie.
- Authentication middleware: runs before all routes. It lets through an explicit allowlist (`GET /health`, `POST /auth/login`). For any other request it finds the session from the cookie. On success it puts the worker (id, username, role) on the request. On failure it answers `401 {"error":"unauthorized"}`. An expired session is deleted at this moment. A session of a deactivated worker is never valid.
- Role guard: a small middleware that a route can use to require a role. A wrong role gives `403 {"error":"forbidden"}`.
- `createApp` takes an optional clock function. The default is the system time.
- Config: reads `NODE_ENV` to decide the `Secure` flag.

**API contracts**

- `POST /auth/login`, public. Body: username and password. Success: `200` with the worker (id, username, role) and a `Set-Cookie` header. It deletes the expired sessions of this worker. Wrong username, wrong password and deactivated worker: `401 {"error":"invalid_credentials"}`. Bad body: `400`.
- `POST /auth/logout`, needs a session. Deletes the current session, clears the cookie, answers `204`.
- `GET /auth/me`, needs a session. Answers `200` with the worker (id, username, role).
- `POST /workers`, role `admin`. Body: username, password, role. Success: `201` with the worker (never the password hash). Taken username: `409`. Bad body, short password or unknown role: `400`.
- `POST /workers/:id/deactivate`, role `admin`. Sets the worker inactive and deletes all their sessions. Success: `204`. Unknown id: `404`. Deactivating an already deactivated worker is not an error.
- There is no registration endpoint and no endpoint to change or reset a password.

**Command line**

- `npm run worker:create` creates a worker from the terminal. It is meant for the first admin. It follows the same rules as `POST /workers`. The password must not be given on the command line, because the shell history would keep it. The command asks for it without echo, or reads it from a variable of the process environment. Choose one and document it in the README or in the command's help text.

**Behaviour rules**

- Login error text is the same for an unknown username and a wrong password. Verification of a password for an unknown username still does comparable work, so response time does not show which usernames exist. Best effort, not a guarantee.
- Session lifetime is 7 days from login, without renewal.
- A worker may have many sessions at once.
- Deactivation cannot be undone in this version.

## Testing Decisions

**What a good test is.** A test checks what a client can see: status codes, response bodies, the `Set-Cookie` header, and the effect on later requests. It does not check private functions, table internals or how the hash is made.

**Seams.**

1. The main seam is HTTP. A test calls `createApp(db)` through `supertest` with an in-memory database (`createDb(":memory:")`). Every behaviour in this spec is tested through this seam: login, logout, `/auth/me`, `/workers`, deactivation, roles, default `401`, cookie flags, session lifetime.
2. The test setup creates the first admin by calling the same worker-creation function that the command-line command uses, directly on the same database. This is a setup step, not a second seam.
3. Session lifetime and expiry are tested with the optional clock function of `createApp`. A test moves the clock past 7 days and checks that the old cookie gives `401`. It does not wait.

**Modules covered.** All modules above are covered through the HTTP seam. They are not tested one by one. The command-line entry point is a thin wrapper and has no test of its own. If the wrapper needs a test later, test it as a separate decision.

**Cases the tests must include.** Success and failure of every endpoint. Same answer for unknown username and wrong password. Deactivated worker refused at login. Deactivation ends existing sessions at once. Logout ends only the current session while another session of the same worker still works. A token that is logged out or expired stops working. A storekeeper gets `403` on admin endpoints. Every route except the two public ones gives `401` without a session, including an unknown path. The database holds a hash of the token and not the raw token (checked through observable behaviour: only the raw cookie value works as a token, a copy of the stored value does not).

**Prior art.** `tests/health.test.ts` uses `supertest`, `createApp` and `createDb(":memory:")`. Follow the same style.

**Existing test to update.** The test "returns 404 JSON for an unknown route" in `tests/health.test.ts` becomes false: an unknown path without a session now gives `401`. Update it to check `401`, and add a test that an unknown path with a valid session gives `404`.

## Out of Scope

- Public registration.
- Change of password, reset of password, reactivation of a deactivated worker.
- Lockout or rate limit on login (known limit in ADR-0003).
- Different permissions for admin and storekeeper in the warehouse endpoints.
- Clients that cannot keep cookies (for example scripts that need a bearer token).
- Session renewal, a list of sessions, ending sessions of other devices on request.
- A background job that cleans expired sessions.
- Audit log of logins.
- The warehouse endpoints themselves (products, stock movements).

## Further Notes

- This feature adds the first tables. The first migration must create both `workers` and `sessions`. Check how migrations are generated and applied in this repository (`drizzle.config.ts`, `db:migrate`) before writing it. In-memory test databases must get the same schema.
- The `GLOSSARY.md` entry for Worker says "There is no public registration" and names `npm run worker:create`. Keep the script name the same.
- Every ticket must be verifiable with a request to the API. For this reason the first ticket includes login. Ticket order: (1) workers, sessions, command-line command and login; (2) default-deny middleware, `/auth/me`, expiry on use and the update of the existing 404 test; (3) logout and session cleanup; (4) `POST /workers`, role guard and deactivation. Tickets are in `issues/`.
