# 03: Logout and many sessions

Status: ready-for-agent

Blocked by: 02-default-deny-and-me

Spec: `../spec.md`. ADR-0003.

## What to build

A worker logs out on one device and stays logged in on another.

- `POST /auth/logout` needs a session. It deletes the current session row, clears the cookie and answers `204`.
- A worker may have many active sessions at the same time. Logout touches only the current one.
- The cleanup of expired sessions at login (from ticket 01) is checked here with a clock test, if ticket 01 did not already test it.

## Acceptance criteria

- [ ] API check: after `POST /auth/logout` answers `204`, the same cookie gives `401` on `GET /auth/me`.
- [ ] API check: the logout answer clears the cookie.
- [ ] API check: a worker logs in twice and gets two cookies. After logout with the first cookie, the second cookie still works on `GET /auth/me`.
- [ ] API check: `POST /auth/logout` without a cookie answers `401`.
- [ ] A test shows that a login removes the expired sessions of that worker and keeps the sessions of other workers.
- [ ] `npm test` and `npm run typecheck` pass.
- [ ] The commit message names this ticket (`03-logout-and-session-cleanup`) and follows Conventional Commits.
