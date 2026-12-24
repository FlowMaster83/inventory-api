# 0002. argon2 for password hashing

Status: accepted

## Context

Workers log in with a password. The API must store passwords so that a leaked database file does not reveal them. Node has `scrypt` built in. The `argon2` package adds a dependency.

## Decision

Hash passwords with the `argon2` package (Argon2id). Store only the encoded hash string. The minimum password length is 10 characters. There are no other complexity rules.

## Consequences

- `argon2` is a native module, like `better-sqlite3` (see ADR-0001). It needs a prebuilt binary or a build toolchain on each platform.
- Before install, check that the installed version supports the Node version in `.nvmrc` and `package.json` (`engines`).
- Argon2id is the current common recommendation for password storage.
- Rejected: `scrypt` from `node:crypto`. It needs no dependency, but the owner chose `argon2`.
