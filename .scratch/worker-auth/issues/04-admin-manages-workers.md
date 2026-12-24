# 04: Admin manages workers

Status: ready-for-agent

Blocked by: 02-default-deny-and-me

Spec: `../spec.md`. ADR-0003. `GLOSSARY.md` (Role, Deactivated worker).

## What to build

An admin creates workers and deactivates a worker who left. A storekeeper cannot do either.

- A role guard that a route can use to require a role. A wrong role gives `403 {"error":"forbidden"}`.
- `POST /workers`, role `admin`. Body: username, password, role. Success: `201` with the worker, never the password hash. Taken username (any letter case): `409`. Bad body, password shorter than 10 characters or unknown role: `400`.
- `POST /workers/:id/deactivate`, role `admin`. Sets the worker inactive and deletes all their sessions. Success: `204`. Unknown id: `404`. A second call for the same worker is not an error. The worker is not deleted from the database. There is no way to undo this in this version.
- No registration endpoint. No change or reset of a password.

## Acceptance criteria

- [ ] API check: an admin calls `POST /workers` and gets `201`. The new worker then logs in with `POST /auth/login`.
- [ ] API check: a storekeeper calls `POST /workers` and `POST /workers/:id/deactivate`. Both answer `403`.
- [ ] API check: `POST /workers` answers `409` for a taken username, and `400` for a short password, an unknown role or a bad body.
- [ ] API check: the response of `POST /workers` has no password hash.
- [ ] API check: after an admin deactivates a worker, that worker's existing cookie gives `401` on `GET /auth/me`, and `POST /auth/login` for that worker gives `401 {"error":"invalid_credentials"}`.
- [ ] API check: deactivating an unknown id gives `404`. Deactivating twice gives `204` both times.
- [ ] Another worker's sessions stay valid after a deactivation.
- [ ] `npm test` and `npm run typecheck` pass.
- [ ] The commit message names this ticket (`04-admin-manages-workers`) and follows Conventional Commits.
