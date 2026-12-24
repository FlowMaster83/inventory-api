# 02: Rename a product

**What to build:** A logged-in worker changes the name of a product. The SKU and the unit stay fixed.

**Blocked by:** 01-create-and-list-products

**Status:** ready-for-agent

Spec: `.scratch/stock-accounting/spec.md`.

- [ ] `PATCH /products/:id` with `{name}` answers `200 {id, name, sku, unit, stock}` with the new name.
- [ ] The name is trimmed and has 1–120 characters, as on create.
- [ ] A body with any other key (`sku`, `unit`, `stock`, unknown) gives `400 {"error":"bad_request"}` and changes nothing.
- [ ] An invalid name or an invalid `:id` gives `400 {"error":"bad_request"}`.
- [ ] An unknown product gives `404 {"error":"not_found"}`.
- [ ] Without a session the answer is `401 {"error":"unauthorized"}`. Both roles can use it.
- [ ] Check by API: `PATCH` with a new name, then `GET /products` shows the new name. `sku`, `unit` and `stock` are unchanged.
- [ ] Tests cover every item above through the HTTP seam.
- [ ] `npm test` and `npm run typecheck` pass.
