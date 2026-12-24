# 04: Record a write-off

**What to build:** A logged-in worker records a write-off of a quantity of a product. The stock goes down. A write-off larger than the stock is refused and changes nothing, so stock is never negative.

**Blocked by:** 03-record-receipt

**Status:** ready-for-agent

Spec: `.scratch/stock-accounting/spec.md`. Terms: Write-off, Stock in `GLOSSARY.md`. Data decisions: ADR-0004.

- [ ] `POST /products/:id/writeoffs` with `{quantity}` answers `201` with the movement (`type: "writeoff"`, same shape as a receipt).
- [ ] After the write-off, `GET /products` shows the reduced stock.
- [ ] A write-off equal to the stock is allowed and leaves stock 0.
- [ ] A write-off larger than the stock gives `409 {"error":"insufficient_stock"}`. The stock does not change and no movement is stored.
- [ ] The stock check and the update are inside one transaction with the movement insert.
- [ ] Quantity rules, `404`, `400` for an invalid `:id`, `401` and role access are the same as for a receipt.
- [ ] One test inserts into the database directly a change that would make stock negative, and expects the `CHECK` to refuse it (Seam 2 in the spec).
- [ ] Check by API: receipt 5, write-off 2, `GET /products` shows `stock: 3`. A write-off of 10 gives `409` and the stock stays 3.
- [ ] Tests cover every item above. All except the `CHECK` test use the HTTP seam.
- [ ] `npm test` and `npm run typecheck` pass.
