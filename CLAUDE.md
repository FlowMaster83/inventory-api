# inventory-api

Small warehouse API: products and their stock movements (receipts and write-offs).

## Stack

- TypeScript, Express, Drizzle ORM, SQLite (file database)
- Auth: database-backed user sessions. Login creates a session row and sets its token in a cookie. A session lives 7 days with no renewal. Deleting the session row invalidates the token.
- Warehouse endpoints require an authenticated worker.

## Workflow

Build the skeleton first. Then build features one by one, each in this order: grilling, spec, tickets, implementation, review.

## Ticket rules

- After implementation, a ticket waits for the user's review. Do not mark it done on your own.
- Mark a ticket done only when the user says the review has passed. Then do these steps in order:
  1. Commit all uncommitted changes of the ticket.
  2. Set `Status: done` in the ticket's markdown file and commit that change.
  3. Push the commits.
- Write commit messages in English, in Conventional Commits format.
- Name the ticket in its commits by number and slug, for example `01-register`. If the tracker is GitHub Issues, use the issue number instead.
- `done` is a lifecycle status. It is not one of the triage labels in `docs/agents/triage-labels.md`.

## Agent skills

### Issue tracker

Issues and specs live as local markdown files under `.scratch/`. See `docs/agents/issue-tracker.md`.

### Triage labels

Default five-role vocabulary, stored in each issue's `Status:` line. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
