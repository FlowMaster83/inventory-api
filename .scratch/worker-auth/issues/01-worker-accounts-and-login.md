# 01: Worker accounts, first admin and login

Status: ready-for-agent

Blocked by: None (can start immediately)

Spec: `../spec.md`. ADR-0002, ADR-0003.

## What to build

An owner creates the first admin from the terminal. That admin logs in through the API and receives a session cookie. This is the first slice through schema, command line, API and tests. The default-deny middleware comes in ticket 02, so in this ticket the cookie is issued but not yet checked by other routes.

- New tables `workers` and `sessions`, with one migration. Workers have a case-insensitive unique username, a password hash, a role (`admin` or `storekeeper`, enforced by a `CHECK`), an active flag and a created time. Sessions hold the worker, the SHA-256 hash of the token, a created time and an expiry time.
- Add the `argon2` dependency (ADR-0002). Before install, check the version against the Node version of the project and check that a prebuilt binary exists for the development platform. If it does not, stop and report.
- A password must have at least 10 characters.
- `npm run worker:create` creates a worker. Its main use is the first admin. The password is never a command-line argument: ask for it without echo, or read it from a process environment variable. Choose one, and document it in the command's help text.
- `POST /auth/login` is public. Body: username and password. Success: `200` with the worker (id, username, role) and a `Set-Cookie` with the session token (`HttpOnly`, `SameSite=Strict`, `Path=/`, `Max-Age` 7 days, `Secure` when `NODE_ENV=production`). Wrong username or wrong password: `401 {"error":"invalid_credentials"}`, the same answer for both. A deactivated worker gets the same `401` (no way to deactivate yet, but the check must exist). Bad body: `400`.
- At login, delete the expired sessions of that worker.
- Read the `Cookie` header with a small own function. Do not add `cookie-parser`.
- `createApp` takes an optional clock function, default is the system time.

## Acceptance criteria

- [ ] API check: after the first admin is created, `POST /auth/login` with the right password answers `200`, returns the worker and sets a cookie with the required flags.
- [ ] API check: wrong password and unknown username both answer `401 {"error":"invalid_credentials"}`. Username matching ignores letter case.
- [ ] API check: a login with a bad body answers `400`.
- [ ] The database stores a hash of the token and not the token.
- [ ] A password shorter than 10 characters is refused, and a taken username (in any letter case) is refused, both by the command and by the worker-creation function.
- [ ] `npm run worker:create` creates a worker. The password is not read from an argument.
- [ ] Tests go through `createApp(db)` with `supertest` and an in-memory database. The test setup creates the first admin with the same function that the command uses.
- [ ] `npm test` and `npm run typecheck` pass.
- [ ] The commit message names this ticket (`01-worker-accounts-and-login`) and follows Conventional Commits.
