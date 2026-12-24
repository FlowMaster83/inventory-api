# 0001. SQLite file database with better-sqlite3

Status: accepted

## Context

The API serves one small shop. Load is low. The team wants no separate database server to install or run.

## Decision

Use a single SQLite file as the database. Access it through Drizzle ORM with the `better-sqlite3` driver. Tests use in-memory SQLite through the same driver.

## Consequences

- No database server to operate. A backup is a copy of one file.
- `better-sqlite3` is synchronous. This is fine at the expected load.
- `better-sqlite3` is a native module. It needs a prebuilt binary or a build toolchain on each platform.
- One writer at a time. Moving to a server database later means changing the Drizzle dialect and driver.
