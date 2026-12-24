# 03: Record a receipt

**What to build:** A logged-in worker records a receipt of a quantity of a product. The stock goes up and a stock movement is stored with the worker who recorded it. This ticket adds the stock movement table and the rules for a quantity.

**Blocked by:** 01-create-and-list-products

**Status:** ready-for-agent

Spec: `.scratch/stock-accounting/spec.md`. Terms: Receipt, Stock movement, Quantity in `GLOSSARY.md`. Data decisions: ADR-0004.

- [ ] `POST /products/:id/receipts` with `{quantity: 2.5}` answers `201` with the movement: `{id, productId, type: "receipt", quantity: 2.5, worker: {id, username}, createdAt}`.
- [ ] `worker` is the worker of the current session. The client cannot send it. `createdAt` is set by the server.
- [ ] After the receipt, `GET /products` shows the new stock.
- [ ] Fractional sums are exact: receipts of `0.1` and `0.2` give stock `0.3`.
- [ ] A quantity that is zero, negative, a string, `null`, a boolean, above 1 000 000, or has more than 3 digits after the decimal point gives `400 {"error":"bad_request"}`. Nothing changes.
- [ ] An unknown product gives `404 {"error":"not_found"}`. An invalid `:id` gives `400`.
- [ ] The stock update and the movement insert are one transaction.
- [ ] Without a session the answer is `401 {"error":"unauthorized"}`. Both roles can use it.
- [ ] Check by API: a receipt of `2.5`, then `GET /products` shows `stock: 2.5`.
- [ ] Tests cover every item above through the HTTP seam.
- [ ] `npm test` and `npm run typecheck` pass.
