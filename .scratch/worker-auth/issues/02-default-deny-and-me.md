# 02: Default-deny and current worker

Status: ready-for-agent

Blocked by: 01-worker-accounts-and-login

Spec: `../spec.md`. ADR-0003.

## What to build

Every endpoint now needs a session, except the public ones. A logged-in worker can ask who they are.

- A global middleware runs before all routes. The public allowlist has `GET /health` and `POST /auth/login`. For any other request it finds the session from the cookie by the hash of the token. On success it puts the worker (id, username, role) on the request. On failure it answers `401 {"error":"unauthorized"}`. Unknown paths without a session also give `401`.
- A session is valid for 7 days from login, with no renewal. An expired session is deleted the first time it is used and gives `401`. A session of a deactivated worker is never valid.
- `GET /auth/me` answers `200` with the worker (id, username, role).
- Update the existing test "returns 404 JSON for an unknown route": without a session it now gives `401`. Add a test that an unknown path with a valid session gives `404`.

## Acceptance criteria

- [ ] API check: `GET /auth/me` with the cookie from login answers `200` with the worker. Without a cookie it answers `401 {"error":"unauthorized"}`.
- [ ] API check: `GET /health` and `POST /auth/login` work without a cookie. Any other path without a cookie, including an unknown path, answers `401`.
- [ ] API check: an unknown path with a valid session answers `404`.
- [ ] API check: when the clock moves 7 days forward, the old cookie answers `401`, and the session row is removed.
- [ ] A made-up or unknown token answers `401`.
- [ ] Tests use the clock function of `createApp`. They do not wait.
- [ ] A new route added to the app is protected without extra code (one test with a temporary route shows it).
- [ ] `npm test` and `npm run typecheck` pass. The updated 404 test is mentioned in the report.
- [ ] The commit message names this ticket (`02-default-deny-and-me`) and follows Conventional Commits.
