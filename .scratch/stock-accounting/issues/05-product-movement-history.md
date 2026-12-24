# 05: Movement history of a product

**What to build:** A logged-in worker reads the movement history of one product, newest first, in pages. Each movement shows who recorded it.

**Blocked by:** 04-record-writeoff

**Status:** ready-for-agent

Spec: `.scratch/stock-accounting/spec.md`. Terms: Stock movement in `GLOSSARY.md`.

- [ ] `GET /products/:id/movements` answers `200 {items, nextBefore}`. `items` are movements, newest first (by id, descending), in the shape from the spec.
- [ ] Each movement has `type`, `quantity`, `createdAt` and `worker: {id, username}`.
- [ ] `limit` is an integer from 1 to 200, default 50. An invalid `limit` or `before` gives `400 {"error":"bad_request"}`.
- [ ] `before` returns only movements with a smaller id. `nextBefore` is the id of the last item when more items exist, otherwise `null`.
- [ ] An unknown product gives `404 {"error":"not_found"}`. An invalid `:id` gives `400`.
- [ ] Movements of other products are not shown.
- [ ] A movement of a deactivated worker still shows that worker as the author.
- [ ] Consistency test: after a mixed series of receipts and write-offs, the stock from `GET /products` equals receipts minus write-offs read from the history.
- [ ] Without a session the answer is `401 {"error":"unauthorized"}`. Both roles can use it.
- [ ] Check by API: after several movements, the history lists them in the right order with their authors. `?limit=1` and then `?before=<nextBefore>` gives the next page.
- [ ] Tests cover every item above through the HTTP seam.
- [ ] `npm test` and `npm run typecheck` pass.
